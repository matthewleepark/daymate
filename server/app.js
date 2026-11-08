// The HTTP API and static file server.
//
// createApp() returns a plain Node request handler, so the tests can start it
// on a random port and call it with fetch(). No framework: each route is one
// small function, which keeps every step visible while you learn.
//
// Request flow:  security headers -> origin check -> find route -> read JSON
//                -> who is asking (session cookie) -> permission check -> handler

import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';

import {
  SESSION_COOKIE, SESSION_DAYS, newToken, hashToken, newInviteCode, normalizeInviteCode,
  parseCookies, sessionCookie, clearedSessionCookie, createRateLimiter,
} from './auth.js';
import { canSeeItem, canEditItem, canMarkDone, canManageFamily, snapshotFor } from './permissions.js';
import { AssistantError } from './assistant.js';
import { ROLES, ACCESS, COLORS, defaultAccess, nextColor, sanitizeItem, itemProblems } from '../web/js/core/family.js';
import { isValidISODate, isValidTime, todayISO } from '../web/js/core/dates.js';
import { buildSampleFamily } from '../web/js/core/sample.js';

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

async function readJson(req, limit) {
  const type = req.headers['content-type'] || '';
  if (!type.startsWith('application/json')) throw new HttpError(415, 'json_required');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'too_large');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return value && typeof value === 'object' ? value : {};
  } catch {
    throw new HttpError(400, 'bad_json');
  }
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export function createApp({ repo, assistant, webRoot, secureCookies = false, log = console }) {
  const root = resolve(webRoot);
  const joinLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 20 });
  const aiLimiter = createRateLimiter({ windowMs: 60_000, max: 20 });

  // ---------- helpers ----------

  function uniqueInviteCode() {
    for (;;) {
      const code = newInviteCode();
      if (!repo.memberByInviteCode(code)) return code;
    }
  }

  function startSession(res, memberId) {
    const token = newToken();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
    repo.createSession(hashToken(token), memberId, expiresAt);
    res.setHeader('Set-Cookie', sessionCookie(token, { secure: secureCookies }));
  }

  function currentMember(req) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token) return null;
    const hash = hashToken(token);
    const session = repo.getSession(hash);
    if (!session) return null;
    if (session.expiresAt < new Date().toISOString()) {
      repo.deleteSession(hash);
      return null;
    }
    return repo.getMember(session.memberId);
  }

  function snapshot(viewer) {
    const household = repo.getHousehold(viewer.householdId);
    return snapshotFor(viewer, household, repo.listMembers(household.id), repo.listItems(household.id));
  }

  function familyMember(viewer, id) {
    const member = repo.getMember(id);
    if (!member || member.householdId !== viewer.householdId) throw new HttpError(404, 'member_not_found');
    return member;
  }

  function visibleItem(viewer, id) {
    const item = repo.getItem(id);
    if (!item || item.householdId !== viewer.householdId || !canSeeItem(viewer, item)) {
      throw new HttpError(404, 'item_not_found');
    }
    return item;
  }

  function understandingContext(viewer, body) {
    return {
      today: isValidISODate(body.today) ? body.today : todayISO(),
      members: repo.listMembers(viewer.householdId).map(({ id, name, role }) => ({ id, name, role })),
      meId: viewer.id,
      locale: cleanText(body.locale, 20) || 'en-US',
      source: body.source === 'voice' ? 'voice' : 'text',
    };
  }

  // ---------- route handlers ----------

  const health = ({ res }) => send(res, 200, { ok: true, ai: assistant.ai });

  function createHousehold({ res, body }) {
    const meName = cleanText(body.me?.name, 40);
    if (!meName) throw new HttpError(400, 'name_required');
    const householdId = randomUUID();
    const meId = randomUUID();
    repo.transaction(() => {
      repo.createHousehold({ id: householdId, name: cleanText(body.householdName, 60) || 'Our family' });
      const added = [];
      const me = {
        id: meId, householdId, name: meName,
        role: ROLES.includes(body.me?.role) ? body.me.role : 'parent',
        color: COLORS[0], access: 'everything', isManager: true, joined: true,
      };
      repo.addMember(me);
      added.push(me);
      const people = Array.isArray(body.members) ? body.members.slice(0, 20) : [];
      for (const p of people) {
        const name = cleanText(p?.name, 40);
        if (!name) continue;
        const role = ROLES.includes(p.role) ? p.role : 'other';
        const access = ACCESS.includes(p.access) ? p.access : defaultAccess(role);
        const member = {
          id: randomUUID(), householdId, name, role, access,
          color: nextColor(added),
          isManager: access === 'everything' && role === 'parent',
          inviteCode: p.invite ? uniqueInviteCode() : null,
          contact: cleanText(p.contact, 120) || null,
        };
        repo.addMember(member);
        added.push(member);
      }
    });
    startSession(res, meId);
    send(res, 201, { snapshot: snapshot(repo.getMember(meId)) });
  }

  function createSampleHousehold({ res, body }) {
    const sample = buildSampleFamily(isValidISODate(body.today) ? body.today : todayISO());
    const ids = new Map();
    const idFor = (id) => {
      if (id == null) return null;
      if (!ids.has(id)) ids.set(id, randomUUID());
      return ids.get(id);
    };
    const householdId = randomUUID();
    repo.transaction(() => {
      repo.createHousehold({ id: householdId, name: sample.household.name, checkinTime: sample.household.checkinTime });
      for (const m of sample.members) {
        repo.addMember({
          ...m, id: idFor(m.id), householdId,
          inviteCode: m.id !== sample.meId && m.role !== 'child' ? uniqueInviteCode() : null,
        });
      }
      for (const it of sample.items) {
        repo.addItem({
          ...it, id: randomUUID(), householdId,
          forIds: it.forIds.map(idFor), responsibleId: idFor(it.responsibleId),
          createdBy: idFor(it.createdBy), doneBy: idFor(it.doneBy),
        });
      }
    });
    const meId = idFor(sample.meId);
    startSession(res, meId);
    send(res, 201, { snapshot: snapshot(repo.getMember(meId)) });
  }

  const me = ({ res, viewer }) => send(res, 200, { snapshot: snapshot(viewer) });

  function updateHousehold({ res, body, viewer }) {
    const household = repo.getHousehold(viewer.householdId);
    repo.updateHousehold(household.id, {
      name: cleanText(body.name, 60) || household.name,
      checkinTime: isValidTime(body.checkinTime) ? body.checkinTime : household.checkinTime,
    });
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  function deleteHousehold({ res, viewer }) {
    repo.deleteHousehold(viewer.householdId);
    send(res, 200, { deleted: true }, { 'Set-Cookie': clearedSessionCookie({ secure: secureCookies }) });
  }

  function exportHousehold({ res, viewer }) {
    const household = repo.getHousehold(viewer.householdId);
    const data = {
      exportedAt: new Date().toISOString(),
      household,
      members: repo.listMembers(household.id).map(({ householdId, ...m }) => m),
      items: repo.listItems(household.id).map(({ householdId, ...it }) => it),
    };
    send(res, 200, data, { 'Content-Disposition': 'attachment; filename="daymate-family-export.json"' });
  }

  function join({ req, res, body }) {
    const ip = req.socket.remoteAddress || 'unknown';
    if (!joinLimiter(ip)) throw new HttpError(429, 'too_many_tries');
    const code = normalizeInviteCode(body.code);
    const member = code && repo.memberByInviteCode(code);
    if (!member) throw new HttpError(404, 'code_not_found');
    repo.markJoined(member.id);
    startSession(res, member.id);
    send(res, 200, { snapshot: snapshot(repo.getMember(member.id)) });
  }

  function logout({ req, res }) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) repo.deleteSession(hashToken(token));
    send(res, 200, { ok: true }, { 'Set-Cookie': clearedSessionCookie({ secure: secureCookies }) });
  }

  function addMember({ res, body, viewer }) {
    const name = cleanText(body.name, 40);
    if (!name) throw new HttpError(400, 'name_required');
    const role = ROLES.includes(body.role) ? body.role : 'other';
    const access = ACCESS.includes(body.access) ? body.access : defaultAccess(role);
    const id = randomUUID();
    repo.addMember({
      id, householdId: viewer.householdId, name, role, access,
      color: nextColor(repo.listMembers(viewer.householdId)),
      isManager: access === 'everything' && role === 'parent',
      inviteCode: body.invite ? uniqueInviteCode() : null,
      contact: cleanText(body.contact, 120) || null,
    });
    send(res, 201, { snapshot: snapshot(viewer), memberId: id });
  }

  function updateMember({ res, body, viewer, params }) {
    const member = familyMember(viewer, params.id);
    const role = ROLES.includes(body.role) ? body.role : member.role;
    // Nobody can lower their own access, so a family can never lock itself out.
    const access = member.id === viewer.id ? member.access : ACCESS.includes(body.access) ? body.access : member.access;
    repo.updateMember(member.id, {
      name: cleanText(body.name, 40) || member.name,
      role,
      access,
      color: COLORS.includes(body.color) ? body.color : member.color,
      contact: body.contact === undefined ? member.contact : cleanText(body.contact, 120) || null,
    });
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  function inviteMember({ res, body, viewer, params }) {
    const member = familyMember(viewer, params.id);
    if (!member.inviteCode || body.newCode === true) repo.setInviteCode(member.id, uniqueInviteCode());
    send(res, 200, { snapshot: snapshot(viewer), memberId: member.id });
  }

  function removeMember({ res, viewer, params }) {
    const member = familyMember(viewer, params.id);
    if (member.id === viewer.id) throw new HttpError(400, 'cannot_remove_self');
    repo.removeMember(member.id); // their sessions are deleted with them
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  function addItem({ res, body, viewer }) {
    const memberIds = repo.listMembers(viewer.householdId).map((m) => m.id);
    const item = sanitizeItem(body, memberIds);
    const problems = itemProblems(item);
    if (problems.length) throw new HttpError(400, 'invalid_item', problems.join(','));
    const id = randomUUID();
    repo.addItem({
      ...item, id, householdId: viewer.householdId, createdBy: viewer.id,
      source: ['text', 'voice', 'photo', 'form'].includes(body.source) ? body.source : 'form',
    });
    send(res, 201, { snapshot: snapshot(viewer), itemId: id });
  }

  function updateItem({ res, body, viewer, params }) {
    const existing = visibleItem(viewer, params.id);
    const keys = Object.keys(body);
    const onlyDone = keys.length > 0 && keys.every((k) => k === 'done');
    const allowed = onlyDone ? canMarkDone(viewer, existing) : canEditItem(viewer, existing);
    if (!allowed) throw new HttpError(403, 'not_allowed');

    let next = { ...existing };
    if (!onlyDone) {
      const memberIds = repo.listMembers(viewer.householdId).map((m) => m.id);
      const merged = sanitizeItem({ ...existing, ...body }, memberIds);
      const problems = itemProblems(merged);
      if (problems.length) throw new HttpError(400, 'invalid_item', problems.join(','));
      next = { ...existing, ...merged };
    }
    if ('done' in body) {
      const done = body.done === true;
      if (done !== existing.done) {
        next.done = done;
        next.doneAt = done ? new Date().toISOString() : null;
        next.doneBy = done ? viewer.id : null;
      }
    }
    repo.updateItem(existing.id, next);
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  function removeItem({ res, viewer, params }) {
    const existing = visibleItem(viewer, params.id);
    if (!canEditItem(viewer, existing)) throw new HttpError(403, 'not_allowed');
    repo.removeItem(existing.id);
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  async function understand({ res, body, viewer }) {
    const text = cleanText(body.text, 500);
    if (!text) throw new HttpError(400, 'text_required');
    if (!aiLimiter(viewer.id)) throw new HttpError(429, 'too_many_tries');
    const result = await assistant.understandText(text, understandingContext(viewer, body));
    send(res, 200, result);
  }

  async function understandPhoto({ res, body, viewer }) {
    const match = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.image || ''));
    if (!match || !PHOTO_TYPES.includes(match[1])) throw new HttpError(400, 'photo_required');
    if (match[2].length > 7_000_000) throw new HttpError(413, 'photo_too_large');
    if (!aiLimiter(viewer.id)) throw new HttpError(429, 'too_many_tries');
    const result = await assistant.understandPhoto(
      { mediaType: match[1], data: match[2] },
      understandingContext(viewer, body),
    );
    send(res, 200, result);
  }

  // ---------- routing table ----------
  // [method, path, handler, options]
  const table = [
    ['GET', '/api/health', health, { open: true }],
    ['POST', '/api/households', createHousehold, { open: true }],
    ['POST', '/api/households/sample', createSampleHousehold, { open: true }],
    ['POST', '/api/join', join, { open: true }],
    ['POST', '/api/logout', logout, { open: true }],
    ['GET', '/api/me', me],
    ['PATCH', '/api/household', updateHousehold, { manager: true }],
    ['DELETE', '/api/household', deleteHousehold, { manager: true }],
    ['GET', '/api/export', exportHousehold, { manager: true }],
    ['POST', '/api/members', addMember, { manager: true }],
    ['PATCH', '/api/members/:id', updateMember, { manager: true }],
    ['POST', '/api/members/:id/invite', inviteMember, { manager: true }],
    ['DELETE', '/api/members/:id', removeMember, { manager: true }],
    ['POST', '/api/items', addItem],
    ['PATCH', '/api/items/:id', updateItem],
    ['DELETE', '/api/items/:id', removeItem],
    ['POST', '/api/understand', understand],
    ['POST', '/api/understand/photo', understandPhoto, { limit: 8_000_000 }],
  ];
  const routes = table.map(([method, path, handler, opts = {}]) => ({
    method,
    handler,
    ...opts,
    keys: [...path.matchAll(/:(\w+)/g)].map((m) => m[1]),
    pattern: new RegExp(`^${path.replace(/:(\w+)/g, '([\\w-]+)')}$`),
  }));

  function matchRoute(method, pathname) {
    let pathMatched = false;
    for (const route of routes) {
      const m = route.pattern.exec(pathname);
      if (!m) continue;
      pathMatched = true;
      if (route.method !== method) continue;
      const params = Object.fromEntries(route.keys.map((k, i) => [k, m[i + 1]]));
      return { route, params };
    }
    if (pathMatched) throw new HttpError(405, 'method_not_allowed');
    return null;
  }

  // Blocks other websites from making requests with this site's cookie (CSRF).
  function checkOrigin(req) {
    if (req.method === 'GET' || req.method === 'HEAD') return;
    const origin = req.headers.origin;
    if (!origin) return;
    let host;
    try {
      host = new URL(origin).host;
    } catch {
      throw new HttpError(403, 'bad_origin');
    }
    if (host !== req.headers.host) throw new HttpError(403, 'bad_origin');
  }

  async function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'method_not_allowed');
    let rel;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      throw new HttpError(400, 'bad_path');
    }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = resolve(root, `.${rel}`);
    // Never serve anything outside web/ (blocks "../../" tricks).
    if (!file.startsWith(root + sep)) throw new HttpError(404, 'not_found');
    let data;
    try {
      data = await readFile(file);
    } catch {
      throw new HttpError(404, 'not_found');
    }
    res.writeHead(200, {
      'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  }

  return async function handle(req, res) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    const url = new URL(req.url, 'http://localhost');
    try {
      if (!url.pathname.startsWith('/api/')) {
        await serveStatic(req, res, url.pathname);
        return;
      }
      checkOrigin(req);
      const found = matchRoute(req.method, url.pathname);
      if (!found) throw new HttpError(404, 'not_found');
      const { route, params } = found;
      const body = req.method === 'POST' || req.method === 'PATCH' ? await readJson(req, route.limit || 100_000) : {};
      let viewer = null;
      if (!route.open) {
        viewer = currentMember(req);
        if (!viewer) throw new HttpError(401, 'signed_out');
        if (route.manager && !canManageFamily(viewer)) throw new HttpError(403, 'managers_only');
      }
      await route.handler({ req, res, body, params, viewer, url });
    } catch (err) {
      if (res.headersSent) return;
      if (err instanceof HttpError) {
        send(res, err.status, { error: err.code });
      } else if (err instanceof AssistantError) {
        send(res, err.code === 'ai_off' ? 503 : 502, { error: err.code });
      } else {
        log.error(err);
        send(res, 500, { error: 'server_error' });
      }
    }
  };
}
