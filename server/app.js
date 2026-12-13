// The HTTP API and static file server.
//
// createApp() returns a plain Node request handler, so the tests can start it
// on a random port and call it with fetch(). No framework: each route is one
// small function, which keeps every step visible while you learn.
//
// Request flow:  security headers -> origin check -> find route -> read JSON
//                -> who is asking (session cookie) -> permission check -> handler
//
// Families, people, items, push, the calendar feed and reading sentences live
// here. Bigger features have their own route modules: routes/handoffs.js
// ("can you take this?" and pickup updates) and routes/connections.js
// (connected calendars and suggestions). Shared helpers are in http.js.

import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';

import {
  SESSION_COOKIE, SESSION_DAYS, INVITE_DAYS, DEVICE_LINK_MINUTES, CSRF_HEADER, newToken, hashToken, newInviteCode, normalizeInviteCode,
  parseCookies, sessionCookie, clearedSessionCookie, createRateLimiter, clientAddress, isSecureRequest,
} from './auth.js';
import { canSeeItem, canEditItem, canMarkDone, canManageFamily, itemWriteProblem, snapshotFor } from './permissions.js';
import { HttpError, send, readJson, cleanText } from './http.js';
import { handoffRoutes } from './routes/handoffs.js';
import { connectionRoutes } from './routes/connections.js';
import { AssistantError } from './assistant.js';
import { buildCalendar } from './ics.js';
import { ROLES, ACCESS, COLORS, defaultAccess, isManagerFor, nextColor, sanitizeItem, itemProblems, cleanPhone } from '../web/js/core/family.js';
import { isValidISODate, isValidTime, todayISO } from '../web/js/core/dates.js';
import { localNow } from './notify.js';
import { connectionView, suggestionView } from './connections.js';
import { FetchError } from './safe-fetch.js';
import { buildSampleFamily } from '../web/js/core/sample.js';

export { HttpError };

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

const AI_DAILY_LIMIT = 150; // AI readings per household per day (cost cap)

const LANGUAGES = ['en', 'es', 'ko'];

function cleanTimeZone(value) {
  if (typeof value !== 'string' || value.length > 60) return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return value;
  } catch {
    return null;
  }
}

const NO_CONNECTIONS = {
  googleOn: false,
  async addIcs() { throw new FetchError('connections_off'); },
  importFile() { throw new FetchError('connections_off'); },
  async sync() { return { added: 0 }; },
  googleStart() { throw new FetchError('google_off'); },
  async googleFinish() { throw new FetchError('google_off'); },
};

export function createApp({
  repo, assistant, pusher = { enabled: false, publicKey: null }, webRoot, connections = NO_CONNECTIONS,
  secureCookies = false, trustProxy = false, publicOrigin = null, log = console,
}) {
  const root = resolve(webRoot);
  // Sign-in guessing: only failures count. Per address, per code, and for the whole server.
  const joinByAddress = createRateLimiter({ windowMs: 15 * 60_000, max: 20 });
  const joinByCode = createRateLimiter({ windowMs: 60 * 60_000, max: 10 });
  const joinGlobal = createRateLimiter({ windowMs: 60_000, max: 300 });
  const signupLimiter = createRateLimiter({ windowMs: 60 * 60_000, max: 30 });
  const aiLimiter = createRateLimiter({ windowMs: 60_000, max: 10 });
  const aiDaily = createRateLimiter({ windowMs: 24 * 60 * 60_000, max: AI_DAILY_LIMIT });

  const secureFor = (req) => secureCookies || isSecureRequest(req, trustProxy);

  // ---------- helpers ----------

  function uniqueInviteCode() {
    for (;;) {
      const code = newInviteCode();
      if (!repo.memberByInviteCode(code)) return code;
    }
  }

  function startSession(req, res, memberId) {
    const token = newToken();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
    repo.createSession(hashToken(token), memberId, expiresAt);
    res.setHeader('Set-Cookie', sessionCookie(token, { secure: secureFor(req) }));
  }

  function inviteExpiry(minutes) {
    return new Date(Date.now() + minutes * 60_000).toISOString();
  }

  /** Refuse a change that would leave the family without anyone in charge. */
  function assertManagersRemain(householdId, exceptId, becomingManager) {
    const managers = repo.listMembers(householdId).filter((m) => m.isManager && m.id !== exceptId).length;
    if (managers + (becomingManager ? 1 : 0) === 0) throw new HttpError(400, 'last_manager');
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
    return {
      ...snapshotFor(viewer, household, repo.listMembers(household.id), repo.listItems(household.id)),
      // My connected calendars and what they found (only ever mine).
      connections: repo.listConnections(viewer.id).map(connectionView),
      suggestions: repo.listSuggestions(viewer.id).map(suggestionView),
      googleSignIn: connections.googleOn,
    };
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
    const household = repo.getHousehold(viewer.householdId);
    return {
      today: isValidISODate(body.today) ? body.today : localNow(household.timeZone).date,
      members: repo.listMembers(viewer.householdId).map(({ id, name, role }) => ({ id, name, role })),
      meId: viewer.id,
      locale: cleanText(body.locale, 20) || 'en-US',
      source: body.source === 'voice' ? 'voice' : 'text',
    };
  }

  // ---------- route handlers ----------

  const health = ({ res }) => send(res, 200, { ok: true, ai: assistant.ai, push: pusher.enabled });

  function createHousehold({ req, res, body }) {
    if (!signupLimiter.allow(clientAddress(req, trustProxy))) throw new HttpError(429, 'too_many_tries');
    const meName = cleanText(body.me?.name, 40);
    if (!meName) throw new HttpError(400, 'name_required');
    const householdId = randomUUID();
    const meId = randomUUID();
    repo.transaction(() => {
      repo.createHousehold({
        id: householdId,
        name: cleanText(body.householdName, 60) || 'Our family',
        timeZone: cleanTimeZone(body.timeZone) || 'UTC',
        language: LANGUAGES.includes(body.language) ? body.language : 'en',
      });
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
          isManager: isManagerFor(role, access),
          inviteCode: p.invite ? uniqueInviteCode() : null,
          inviteExpiresAt: p.invite ? inviteExpiry(INVITE_DAYS * 24 * 60) : null,
          contact: cleanText(p.contact, 120) || null,
        };
        repo.addMember(member);
        added.push(member);
      }
    });
    startSession(req, res, meId);
    send(res, 201, { snapshot: snapshot(repo.getMember(meId)) });
  }

  function createSampleHousehold({ req, res, body }) {
    if (!signupLimiter.allow(clientAddress(req, trustProxy))) throw new HttpError(429, 'too_many_tries');
    const sample = buildSampleFamily(isValidISODate(body.today) ? body.today : todayISO());
    const ids = new Map();
    const idFor = (id) => {
      if (id == null) return null;
      if (!ids.has(id)) ids.set(id, randomUUID());
      return ids.get(id);
    };
    const householdId = randomUUID();
    repo.transaction(() => {
      repo.createHousehold({
        id: householdId, name: sample.household.name, checkinTime: sample.household.checkinTime,
        timeZone: cleanTimeZone(body.timeZone) || 'UTC', language: LANGUAGES.includes(body.language) ? body.language : 'en',
      });
      for (const m of sample.members) {
        const invited = m.id !== sample.meId && m.role !== 'child';
        repo.addMember({
          ...m, id: idFor(m.id), householdId, isManager: isManagerFor(m.role, m.access),
          inviteCode: invited ? uniqueInviteCode() : null,
          inviteExpiresAt: invited ? inviteExpiry(INVITE_DAYS * 24 * 60) : null,
        });
        if (m.phone) repo.setPhone(idFor(m.id), m.phone);
      }
      for (const it of sample.items) {
        const id = randomUUID();
        repo.addItem({
          ...it, id, householdId,
          forIds: it.forIds.map(idFor), responsibleId: idFor(it.responsibleId),
          createdBy: idFor(it.createdBy), doneBy: idFor(it.doneBy),
        });
        if (it.askTo) repo.setAsk(id, { to: idFor(it.askTo), by: idFor(it.askBy), note: it.askNote || null, date: it.askDate || null });
      }
    });
    const meId = idFor(sample.meId);
    startSession(req, res, meId);
    send(res, 201, { snapshot: snapshot(repo.getMember(meId)) });
  }

  /** Who am I? Answers "nobody yet" on a fresh device instead of an error. */
  const me = ({ req, res }) => {
    const viewer = currentMember(req);
    send(res, 200, { snapshot: viewer ? snapshot(viewer) : null });
  };

  function updateHousehold({ res, body, viewer }) {
    const household = repo.getHousehold(viewer.householdId);
    repo.updateHousehold(household.id, {
      name: cleanText(body.name, 60) || household.name,
      checkinTime: isValidTime(body.checkinTime) ? body.checkinTime : household.checkinTime,
      timeZone: cleanTimeZone(body.timeZone) || household.timeZone,
      language: LANGUAGES.includes(body.language) ? body.language : household.language,
    });
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  function deleteHousehold({ req, res, viewer }) {
    repo.deleteHousehold(viewer.householdId);
    send(res, 200, { deleted: true }, { 'Set-Cookie': clearedSessionCookie({ secure: secureFor(req) }) });
  }

  function exportHousehold({ res, viewer }) {
    const household = repo.getHousehold(viewer.householdId);
    const data = {
      exportedAt: new Date().toISOString(),
      household,
      // Codes are credentials: never put them in a file that gets emailed around.
      members: repo.listMembers(household.id).map(({ householdId, inviteCode, inviteExpiresAt, feedToken, ...m }) => m),
      items: repo.listItems(household.id).map(({ householdId, ...it }) => it),
    };
    send(res, 200, data, { 'Content-Disposition': 'attachment; filename="daymate-family-export.json"' });
  }

  function join({ req, res, body }) {
    const address = clientAddress(req, trustProxy);
    if (joinByAddress.blocked(address) || joinGlobal.blocked('all')) throw new HttpError(429, 'too_many_tries');
    const code = normalizeInviteCode(body.code);
    if (code && joinByCode.blocked(code)) throw new HttpError(429, 'too_many_tries');
    const member = code && repo.memberByInviteCode(code);
    const expired = member && member.inviteExpiresAt && member.inviteExpiresAt < new Date().toISOString();
    if (!member || expired) {
      // Only wrong guesses count against the limits.
      joinByAddress.record(address);
      joinGlobal.record('all');
      if (code) joinByCode.record(code);
      if (expired) repo.setInviteCode(member.id, null);
      throw new HttpError(expired ? 410 : 404, expired ? 'code_expired' : 'code_not_found');
    }
    // A code works once. The manager can make a new one any time.
    repo.setInviteCode(member.id, null);
    repo.markJoined(member.id);
    startSession(req, res, member.id);
    send(res, 200, { snapshot: snapshot(repo.getMember(member.id)) });
  }

  function logout({ req, res }) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) repo.deleteSession(hashToken(token));
    send(res, 200, { ok: true }, { 'Set-Cookie': clearedSessionCookie({ secure: secureFor(req) }) });
  }

  /** Sign out of every device (including this one). */
  function logoutEverywhere({ req, res, viewer }) {
    repo.deleteSessionsForMember(viewer.id);
    send(res, 200, { ok: true }, { 'Set-Cookie': clearedSessionCookie({ secure: secureFor(req) }) });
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
      isManager: isManagerFor(role, access),
      inviteCode: body.invite ? uniqueInviteCode() : null,
      inviteExpiresAt: body.invite ? inviteExpiry(INVITE_DAYS * 24 * 60) : null,
      contact: cleanText(body.contact, 120) || null,
    });
    send(res, 201, { snapshot: snapshot(viewer), memberId: id });
  }

  function updateMember({ res, body, viewer, params }) {
    const member = familyMember(viewer, params.id);
    // Nobody can change their own role or access, so a family can never lock itself out.
    const self = member.id === viewer.id;
    const role = !self && ROLES.includes(body.role) ? body.role : member.role;
    const access = !self && ACCESS.includes(body.access) ? body.access : member.access;
    const isManager = isManagerFor(role, access);
    if (member.isManager && !isManager) assertManagersRemain(viewer.householdId, member.id, false);
    if (body.phone !== undefined) {
      const phone = cleanPhone(body.phone);
      if (body.phone && !phone) throw new HttpError(400, 'bad_phone');
      repo.setPhone(member.id, phone);
    }
    repo.updateMember(member.id, {
      name: cleanText(body.name, 40) || member.name,
      role,
      access,
      isManager,
      color: COLORS.includes(body.color) ? body.color : member.color,
      contact: body.contact === undefined ? member.contact : cleanText(body.contact, 120) || null,
    });
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  /**
   * Make (or re-make) an invite code. For someone else it lasts a week; for
   * yourself ("use Daymate on another device") only ten minutes.
   */
  function inviteMember({ res, body, viewer, params }) {
    const member = familyMember(viewer, params.id);
    const stillValid = member.inviteCode && (!member.inviteExpiresAt || member.inviteExpiresAt > new Date().toISOString());
    if (!stillValid || body.newCode === true) {
      const minutes = member.id === viewer.id ? DEVICE_LINK_MINUTES : INVITE_DAYS * 24 * 60;
      repo.setInviteCode(member.id, uniqueInviteCode(), inviteExpiry(minutes));
    }
    send(res, 200, { snapshot: snapshot(viewer), memberId: member.id });
  }

  function removeMember({ res, viewer, params }) {
    const member = familyMember(viewer, params.id);
    if (member.id === viewer.id) throw new HttpError(400, 'cannot_remove_self');
    if (member.isManager) assertManagersRemain(viewer.householdId, member.id, false);
    repo.removeMember(member.id); // their sessions and devices are deleted with them
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  function addItem({ res, body, viewer }) {
    const memberIds = repo.listMembers(viewer.householdId).map((m) => m.id);
    const item = sanitizeItem(body, memberIds);
    const problems = itemProblems(item);
    if (problems.length) throw new HttpError(400, 'invalid_item', problems.join(','));
    const writeProblem = itemWriteProblem(viewer, item);
    if (writeProblem) throw new HttpError(403, writeProblem);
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
    // { done, date } ticks one day of a repeating item; { done } alone ticks a normal item.
    const onlyDone = keys.length > 0 && keys.every((k) => k === 'done' || k === 'date');
    const allowed = onlyDone ? canMarkDone(viewer, existing) : canEditItem(viewer, existing);
    if (!allowed) throw new HttpError(403, 'not_allowed');

    let next = { ...existing };
    if (!onlyDone) {
      const memberIds = repo.listMembers(viewer.householdId).map((m) => m.id);
      const merged = sanitizeItem({ ...existing, ...body }, memberIds);
      const problems = itemProblems(merged);
      if (problems.length) throw new HttpError(400, 'invalid_item', problems.join(','));
      const writeProblem = itemWriteProblem(viewer, merged);
      if (writeProblem) throw new HttpError(403, writeProblem);
      next = { ...existing, ...merged };
    }
    if ('done' in body) {
      const done = body.done === true;
      if (existing.repeat !== 'none' && isValidISODate(body.date)) {
        const set = new Set(existing.doneDates);
        if (done) set.add(body.date);
        else set.delete(body.date);
        next.doneDates = [...set].sort();
      } else if (done !== existing.done) {
        next.done = done;
        next.doneAt = done ? new Date().toISOString() : null;
        next.doneBy = done ? viewer.id : null;
      }
    }
    repo.updateItem(existing.id, next);
    // A new owner makes an open "can you take this?" question moot.
    if (existing.askTo && next.responsibleId !== existing.responsibleId) repo.setAsk(existing.id, { to: null });
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  /** Things a person may change about themselves (today: the phone number the family can call). */
  function updateMe({ res, body, viewer }) {
    if (body.phone !== undefined) {
      const phone = cleanPhone(body.phone);
      if (body.phone && !phone) throw new HttpError(400, 'bad_phone');
      repo.setPhone(viewer.id, phone);
    }
    send(res, 200, { snapshot: snapshot(repo.getMember(viewer.id)) });
  }

  function removeItem({ res, viewer, params, url }) {
    const existing = visibleItem(viewer, params.id);
    if (!canEditItem(viewer, existing)) throw new HttpError(403, 'not_allowed');
    const onlyDate = url.searchParams.get('date');
    if (onlyDate && existing.repeat !== 'none' && isValidISODate(onlyDate)) {
      // Remove just this one day of a repeating item.
      const skipDates = [...new Set([...existing.skipDates, onlyDate])].sort();
      repo.updateItem(existing.id, { ...existing, skipDates });
    } else {
      repo.removeItem(existing.id);
    }
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  // ---------- push notifications ----------

  const pushKey = ({ res }) => send(res, 200, { enabled: pusher.enabled, publicKey: pusher.publicKey });

  function pushSubscribe({ req, res, body, viewer }) {
    if (!pusher.enabled) throw new HttpError(503, 'push_off');
    const sub = body.subscription || {};
    const endpoint = typeof sub.endpoint === 'string' && /^https:\/\//.test(sub.endpoint) ? sub.endpoint.slice(0, 1000) : null;
    const p256dh = typeof sub.keys?.p256dh === 'string' ? sub.keys.p256dh.slice(0, 200) : null;
    const auth = typeof sub.keys?.auth === 'string' ? sub.keys.auth.slice(0, 100) : null;
    if (!endpoint || !p256dh || !auth) throw new HttpError(400, 'bad_subscription');
    repo.savePushSubscription({ endpoint, memberId: viewer.id, p256dh, auth, userAgent: cleanText(req.headers['user-agent'], 200) });
    send(res, 200, { ok: true });
  }

  function pushUnsubscribe({ res, body, viewer }) {
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
    // A person may only remove their own device.
    if (endpoint && repo.pushSubscriptionsFor(viewer.id).some((s) => s.endpoint === endpoint)) repo.deletePushSubscription(endpoint);
    send(res, 200, { ok: true });
  }

  async function pushTest({ res, viewer }) {
    if (!pusher.enabled) throw new HttpError(503, 'push_off');
    const household = repo.getHousehold(viewer.householdId);
    const words = {
      en: ['Reminders are on', 'Daymate will remind you here.'],
      es: ['Los recordatorios están activados', 'Daymate te avisará aquí.'],
      ko: ['알림이 켜졌어요', 'Daymate가 여기로 알려 드릴게요.'],
    }[household.language] || ['Reminders are on', 'Daymate will remind you here.'];
    const delivered = await pusher.sendToMember(viewer.id, {
      title: words[0],
      body: words[1],
      url: '#/today',
      tag: 'test',
    });
    send(res, 200, { delivered });
  }

  // ---------- calendar feed ----------

  function newFeedToken() {
    for (;;) {
      const token = randomBytes(24).toString('base64url');
      if (!repo.memberByFeedToken(token)) return token;
    }
  }

  function myFeed({ res, viewer, body }) {
    if (!viewer.feedToken || body.newToken === true) repo.setFeedToken(viewer.id, newFeedToken());
    send(res, 200, { token: repo.getMember(viewer.id).feedToken });
  }

  function calendarFeed({ res, params }) {
    const member = repo.memberByFeedToken(params.token);
    if (!member) throw new HttpError(404, 'not_found');
    const household = repo.getHousehold(member.householdId);
    const members = repo.listMembers(household.id);
    const items = repo.listItems(household.id).filter((it) => canSeeItem(member, it));
    const body = buildCalendar({ household, items, members, calendarName: `${household.name} · Daymate` });
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'private, max-age=300',
      'Content-Disposition': 'inline; filename="daymate.ics"',
    });
    res.end(body);
  }

  async function understand({ res, body, viewer }) {
    const text = cleanText(body.text, 500);
    if (!text) throw new HttpError(400, 'text_required');
    if (assistant.ai && (!aiLimiter.allow(viewer.id) || !aiDaily.allow(viewer.householdId))) throw new HttpError(429, 'too_many_tries');
    const result = await assistant.understandText(text, understandingContext(viewer, body));
    send(res, 200, result);
  }

  async function understandPhoto({ res, body, viewer }) {
    const match = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.image || ''));
    if (!match || !PHOTO_TYPES.includes(match[1])) throw new HttpError(400, 'photo_required');
    if (match[2].length > 7_000_000) throw new HttpError(413, 'photo_too_large');
    if (!aiLimiter.allow(viewer.id) || !aiDaily.allow(viewer.householdId)) throw new HttpError(429, 'too_many_tries');
    const result = await assistant.understandPhoto(
      { mediaType: match[1], data: match[2] },
      understandingContext(viewer, body),
    );
    send(res, 200, result);
  }

  // ---------- routes that live in their own modules ----------
  const ctx = {
    repo, pusher, connections, publicOrigin, trustProxy, log,
    snapshot, visibleItem, familyMember,
  };

  // ---------- routing table ----------
  // [method, path, handler, options]
  const table = [
    ['GET', '/api/health', health, { open: true }],
    ['POST', '/api/households', createHousehold, { open: true }],
    ['POST', '/api/households/sample', createSampleHousehold, { open: true }],
    ['POST', '/api/join', join, { open: true }],
    ['POST', '/api/logout', logout, { open: true }],
    ['POST', '/api/logout/all', logoutEverywhere],
    ['GET', '/api/me', me, { open: true }],
    ['PATCH', '/api/me', updateMe],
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
    ['GET', '/api/push/key', pushKey, { open: true }],
    ['POST', '/api/push/subscribe', pushSubscribe],
    ['POST', '/api/push/unsubscribe', pushUnsubscribe],
    ['POST', '/api/push/test', pushTest],
    ['POST', '/api/me/feed', myFeed],
    ['GET', '/api/feed/:token.ics', calendarFeed, { open: true }],
    ...handoffRoutes(ctx),
    ...connectionRoutes(ctx),
  ];
  const routes = table.map(([method, path, handler, opts = {}]) => ({
    method,
    handler,
    ...opts,
    keys: [...path.matchAll(/:(\w+)/g)].map((m) => m[1]),
    pattern: new RegExp(`^${path.replace(/\./g, '\\.').replace(/:(\w+)/g, '([\\w-]+)')}$`),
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

  // Blocks other websites from making requests with this site's cookie (CSRF):
  // every state-changing call must carry a custom header (a plain HTML form
  // or cross-site fetch cannot add one), and an Origin header, when present,
  // must match this site.
  function checkOrigin(req) {
    if (req.method === 'GET' || req.method === 'HEAD') return;
    if (req.headers[CSRF_HEADER] !== '1') throw new HttpError(403, 'bad_origin');
    const origin = req.headers.origin;
    if (!origin) return;
    let host;
    try {
      host = new URL(origin).host;
    } catch {
      throw new HttpError(403, 'bad_origin');
    }
    const expected = publicOrigin ? new URL(publicOrigin).host
      : trustProxy && req.headers['x-forwarded-host'] ? String(req.headers['x-forwarded-host']).split(',')[0].trim()
      : req.headers.host;
    if (host !== expected) throw new HttpError(403, 'bad_origin');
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
    if (isSecureRequest(req, trustProxy)) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    const url = new URL(req.url, 'http://localhost');
    try {
      // Android "Share to Daymate" before the service worker is ready: just open Add.
      if (url.pathname === '/share-target' && req.method === 'POST') {
        res.writeHead(303, { Location: './#/add' });
        res.end();
        return;
      }
      if (!url.pathname.startsWith('/api/')) {
        await serveStatic(req, res, url.pathname);
        return;
      }
      checkOrigin(req);
      const found = matchRoute(req.method, url.pathname);
      if (!found) throw new HttpError(404, 'not_found');
      const { route, params } = found;
      // Who is asking? Decided before any body is read, so strangers cannot make us buffer megabytes.
      let viewer = null;
      if (!route.open) {
        viewer = currentMember(req);
        if (!viewer) throw new HttpError(401, 'signed_out');
        if (route.manager && !canManageFamily(viewer)) throw new HttpError(403, 'managers_only');
      }
      const limit = route.limit || (route.open ? 16_000 : 100_000);
      const body = req.method === 'POST' || req.method === 'PATCH' ? await readJson(req, limit) : {};
      await route.handler({ req, res, body, params, viewer, url });
    } catch (err) {
      if (res.headersSent) return;
      if (err instanceof HttpError) {
        send(res, err.status, { error: err.code });
      } else if (err instanceof FetchError) {
        const unreachable = ['calendar_unreachable', 'calendar_timeout', 'google_failed'].includes(err.code);
        send(res, unreachable ? 502 : 400, { error: err.code });
      } else if (err instanceof AssistantError) {
        send(res, err.code === 'ai_off' ? 503 : 502, { error: err.code });
      } else {
        log.error(err);
        send(res, 500, { error: 'server_error' });
      }
    }
  };
}
