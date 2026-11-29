// Fetching a calendar link that a family member pasted, safely.
//
// A pasted link is untrusted. Without care, someone could paste
// http://192.168.1.1/admin or http://169.254.169.254/ (cloud metadata) and make
// the server fetch things on its own network (SSRF). So:
//   - only http and https (webcal:// is turned into https://),
//   - every address the name resolves to must be public, and the connection
//     is pinned to the address we checked (no DNS rebinding between check and use),
//   - at most 3 redirects, each checked the same way,
//   - a time limit and a size limit.

import http from 'node:http';
import https from 'node:https';
import { lookup } from 'node:dns';
import { isIP } from 'node:net';

export class FetchError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

/** Is this IP address on a private, local or special-purpose network? */
export function isPrivateAddress(ip) {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0)
      || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === '::' || x === '::1') return true;
    if (x.startsWith('::ffff:')) return isPrivateAddress(x.slice(7));
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x);
  }
  return true;
}

/** Turn what people paste into a fetchable URL, or throw. */
export function normalizeCalendarUrl(input) {
  let text = String(input || '').trim();
  if (/^webcals?:\/\//i.test(text)) text = text.replace(/^webcals?:/i, 'https:');
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new FetchError('bad_url');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new FetchError('bad_url');
  if (url.username || url.password) throw new FetchError('bad_url');
  return url;
}

function checkedLookup(hostname, options, callback) {
  lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err);
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
      return callback(new FetchError('blocked_address'));
    }
    const first = addresses[0];
    if (options && options.all) return callback(null, addresses);
    return callback(null, first.address, first.family);
  });
}

/**
 * GET a URL and return its text. Options: maxBytes, timeoutMs, headers.
 * allowPrivate is for tests only.
 */
export function safeFetchText(input, { maxBytes = 3_000_000, timeoutMs = 12_000, headers = {}, allowPrivate = false, redirects = 3 } = {}) {
  const url = input instanceof URL ? input : normalizeCalendarUrl(input);
  if (!allowPrivate && isIP(url.hostname) && isPrivateAddress(url.hostname)) {
    return Promise.reject(new FetchError('blocked_address'));
  }
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.get(url, {
      headers: { 'User-Agent': 'Daymate calendar reader', Accept: 'text/calendar, text/plain, */*', ...headers },
      lookup: allowPrivate ? undefined : checkedLookup,
      timeout: timeoutMs,
    }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if (redirects <= 0) return reject(new FetchError('too_many_redirects'));
        let next;
        try {
          next = normalizeCalendarUrl(new URL(res.headers.location, url).href);
        } catch (err) {
          return reject(err);
        }
        return resolve(safeFetchText(next, { maxBytes, timeoutMs, headers, allowPrivate, redirects: redirects - 1 }));
      }
      if (status === 401 || status === 403) {
        res.resume();
        return reject(new FetchError('not_allowed_by_calendar'));
      }
      if (status < 200 || status >= 300) {
        res.resume();
        return reject(new FetchError('calendar_unreachable', `HTTP ${status}`));
      }
      let size = 0;
      const chunks = [];
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          req.destroy(new FetchError('calendar_too_large'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new FetchError('calendar_timeout')));
    req.on('error', (err) => reject(err instanceof FetchError ? err : new FetchError(err.code === 'blocked_address' ? 'blocked_address' : 'calendar_unreachable', err.message)));
  });
}
