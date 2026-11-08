// Sessions, invite codes and a small rate limiter.
//
// How signing in works:
//   1. When someone creates a family (or joins with an invite code), the
//      server makes a long random *session token* and sends it to the browser
//      in an HttpOnly cookie. JavaScript on the page cannot read that cookie,
//      which protects it from cross-site scripting.
//   2. The database only stores a SHA-256 *hash* of the token. If the database
//      leaked, the hashes could not be used to sign in.
//   3. Every API request looks the hash up to find out which family member is
//      asking, and the permissions module decides what they may see.

import { randomBytes, createHash } from 'node:crypto';

export const SESSION_COOKIE = 'dm_session';
export const SESSION_DAYS = 30;

export function newToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

// No 0/O or 1/I, so codes are easy to read aloud over the phone.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 characters

export function newInviteCode() {
  const bytes = randomBytes(8);
  let code = '';
  for (const b of bytes) code += CODE_ALPHABET[b % 32]; // 256 % 32 === 0, so no bias
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** Accepts "k7qp 2m4x", "K7QP2M4X", "k7qp-2m4x" ... returns "K7QP-2M4X" or null. */
export function normalizeInviteCode(input) {
  const raw = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length !== 8) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    if (key) out[key] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionCookie(token, { secure }) {
  return [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_DAYS * 86400}`,
    secure ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

export function clearedSessionCookie({ secure }) {
  return [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0', secure ? 'Secure' : '']
    .filter(Boolean).join('; ');
}

/**
 * Allows `max` attempts per key (for example an IP address) in a sliding
 * window. Used on the join endpoint so nobody can guess invite codes.
 */
export function createRateLimiter({ windowMs, max }) {
  const hits = new Map();
  return function allow(key) {
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 10_000) hits.clear(); // keep memory bounded
    return true;
  };
}
