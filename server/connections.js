// Calendars and inboxes a family member connected, and the suggestions they produce.
//
// Kinds of connection:
//   ics              a private calendar link (Google "secret address in iCal
//                    format", iCloud shared calendar, Outlook published
//                    calendar, a school or team calendar). Works with no setup.
//   file             a calendar file (.ics) someone uploaded once.
//   google-calendar  Google sign-in, read-only Calendar access.
//   gmail            Google sign-in, read-only Gmail access; recent emails that
//                    mention a day become suggestions.
//
// Google sign-in turns on when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.
// Everything found becomes a *suggestion*. Nothing is added to the family plan
// until the person taps Add (the same rule as everywhere else in Daymate).

import { randomUUID, randomBytes } from 'node:crypto';
import { parseIcs, eventsToProposals, alreadyPlanned } from '../web/js/core/ics-import.js';
import { understandText, buildProposal } from '../web/js/core/understand.js';
import { canSeeItem } from './permissions.js';
import { localNow } from './notify.js';
import { FetchError, safeFetchText, normalizeCalendarUrl } from './safe-fetch.js';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const SCOPES = {
  'google-calendar': 'https://www.googleapis.com/auth/calendar.readonly',
  gmail: 'https://www.googleapis.com/auth/gmail.readonly',
};
const SYNC_EVERY_MS = 30 * 60_000;
const STATE_MINUTES = 10;

export const PROVIDERS = ['google', 'apple', 'outlook', 'school', 'other'];

/** What the app may see about a connection: never the secret. */
export function connectionView(c) {
  return {
    id: c.id, kind: c.kind, provider: c.provider, label: c.label, account: c.account,
    status: c.status, lastError: c.lastError, lastSyncAt: c.lastSyncAt, eventCount: c.eventCount, createdAt: c.createdAt,
  };
}

export function suggestionView(s) {
  return { id: s.id, connectionId: s.connectionId, proposal: s.proposal, createdAt: s.createdAt };
}

async function defaultFetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new FetchError(res.status === 401 ? 'google_signed_out' : 'google_failed', data.error_description || data.error?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * @param {object} o
 * @param {object} o.repo, o.vault ({ seal, open }), o.assistant, o.pusher
 * @param {object} [o.google] { clientId, clientSecret } (sign-in off when missing)
 * @param {Function} [o.fetchText] (url) => text, for calendar links (tests pass a fake)
 * @param {Function} [o.fetchJson] (url, options) => json, for Google (tests pass a fake)
 */
export function createConnections({ repo, vault, assistant, pusher = { enabled: false }, google = {}, fetchText = safeFetchText, fetchJson = defaultFetchJson, log = console }) {
  const googleOn = Boolean(google.clientId && google.clientSecret);
  const pendingStates = new Map(); // state -> { memberId, kind, redirectUri, expires }

  // ---------- turning sources into proposals ----------

  function context(member) {
    const household = repo.getHousehold(member.householdId);
    const members = repo.listMembers(household.id).map(({ id, name, role }) => ({ id, name, role }));
    const { date: today } = localNow(household.timeZone);
    return { household, members, today, timeZone: household.timeZone };
  }

  async function googleAccessToken(conn) {
    const refreshToken = vault.open(conn.secret);
    if (!refreshToken) throw new FetchError('google_signed_out');
    const data = await fetchJson(GOOGLE_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: google.clientId, client_secret: google.clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }).toString(),
    });
    return data.access_token;
  }

  /** Google Calendar events -> the same shape the .ics reader makes. */
  function googleEventToIcs(e) {
    const when = (w) => {
      if (!w) return null;
      if (w.date) return { date: w.date, time: null, utc: false, tz: null };
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(w.dateTime || '');
      if (!m) return null;
      // dateTime has an offset; convert through UTC so the zone math is exact.
      const d = new Date(w.dateTime);
      const iso = d.toISOString();
      return { date: iso.slice(0, 10), time: iso.slice(11, 16), utc: true, tz: null };
    };
    return {
      uid: `${e.id}@google`, summary: e.summary || '', location: e.location || '', start: when(e.start), end: when(e.end),
      status: e.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED', exdates: [],
    };
  }

  async function proposalsFor(conn, member) {
    const ctx = context(member);
    const base = { today: ctx.today, timeZone: ctx.timeZone, members: ctx.members, ownerId: member.id, days: 60, sourceLabel: conn.label };
    if (conn.kind === 'ics') {
      const url = vault.open(conn.secret);
      if (!url) throw new FetchError('bad_url');
      const { events } = parseIcs(await fetchText(url));
      return { list: eventsToProposals(events, base), count: events.length };
    }
    if (conn.kind === 'google-calendar') {
      const token = await googleAccessToken(conn);
      const timeMin = new Date().toISOString();
      const timeMax = new Date(Date.now() + 60 * 86400_000).toISOString();
      const data = await fetchJson(`https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const events = (data.items || []).map(googleEventToIcs).filter((e) => e.start);
      return { list: eventsToProposals(events, base), count: events.length };
    }
    if (conn.kind === 'gmail') {
      const token = await googleAccessToken(conn);
      const auth = { headers: { Authorization: `Bearer ${token}` } };
      const q = encodeURIComponent('newer_than:14d -category:promotions -category:social -category:forums');
      const listing = await fetchJson(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=25&q=${q}`, auth);
      const list = [];
      for (const msg of (listing.messages || []).slice(0, 25)) {
        const full = await fetchJson(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`, auth);
        const header = (name) => (full.payload?.headers || []).find((h) => h.name.toLowerCase() === name)?.value || '';
        const subject = header('subject');
        const text = `${subject}. ${full.snippet || ''}`.slice(0, 500);
        // The AI reader (when on) handles messy emails in any language; otherwise the rules engine.
        let proposals = [];
        try {
          proposals = assistant?.ai
            ? (await assistant.understandText(text, { today: ctx.today, members: ctx.members, meId: member.id, locale: 'en-US', source: 'text' })).proposals || []
            : [understandText(text, { today: ctx.today, members: ctx.members, meId: member.id })];
        } catch {
          proposals = [];
        }
        proposals.filter((p) => p.date && p.date >= ctx.today).forEach((p, i) => {
          const proposal = buildProposal({ ...p }, { members: ctx.members, guessed: p.guessed || [], source: 'email', evidence: subject, original: subject });
          list.push({ key: `gmail|${msg.id}|${i}`, proposal });
        });
      }
      return { list, count: (listing.messages || []).length };
    }
    return { list: [], count: 0 };
  }

  /** Store new suggestions (skipping ones already planned or already decided). Returns how many are new. */
  function store(conn, member, list) {
    const items = repo.listItems(member.householdId).filter((it) => canSeeItem(member, it));
    // Already waiting from another source (the same school event in two calendars) counts too.
    const waiting = repo.listSuggestions(member.id).map((sg) => sg.proposal);
    let added = 0;
    for (const { key, proposal } of list) {
      if (alreadyPlanned(proposal, items) || alreadyPlanned(proposal, waiting)) continue;
      const isNew = repo.addSuggestion({
        id: randomUUID(), householdId: member.householdId, memberId: member.id, connectionId: conn?.id ?? null,
        // Files are keyed by the event alone, so importing the same file again adds nothing new.
        sourceKey: conn?.kind === 'file' ? `file|${key}` : `${conn?.id || 'file'}|${key}`, proposal,
      });
      if (isNew) waiting.push(proposal);
      if (isNew) added++;
    }
    return added;
  }

  function tell(member, conn, added) {
    if (!added || !pusher.enabled) return;
    const lang = repo.getHousehold(member.householdId).language;
    const words = {
      en: [added === 1 ? 'Daymate found 1 new thing' : `Daymate found ${added} new things`, `In ${conn.label}. Tap to review.`],
      es: [added === 1 ? 'Daymate encontró 1 cosa nueva' : `Daymate encontró ${added} cosas nuevas`, `En ${conn.label}. Toca para revisar.`],
      ko: [`Daymate가 새 일정 ${added}개를 찾았어요`, `${conn.label}에서. 눌러서 확인하세요.`],
    }[lang] || null;
    const [title, body] = words || [`Daymate found ${added} new things`, `In ${conn.label}.`];
    Promise.resolve(pusher.sendToMember(member.id, { title, body, url: '#/today?suggestions=1', tag: `found-${conn.id}` })).catch(() => {});
  }

  async function sync(conn, { notify = true } = {}) {
    const member = repo.getMember(conn.memberId);
    if (!member) return { added: 0 };
    try {
      const { list, count } = await proposalsFor(conn, member);
      const added = store(conn, member, list);
      repo.markConnectionSynced(conn.id, { status: 'ok', error: null, count });
      if (notify) tell(member, conn, added);
      return { added, count };
    } catch (err) {
      const code = err instanceof FetchError ? err.code : 'sync_failed';
      repo.markConnectionSynced(conn.id, { status: 'error', error: code, count: conn.eventCount });
      log.warn?.(`[connections] ${conn.kind} ${conn.id} failed: ${code}`);
      return { added: 0, error: code };
    }
  }

  // ---------- adding connections ----------

  /** A calendar link. Checks it works before saving it. */
  async function addIcs(member, { url, label, provider }) {
    const normalized = normalizeCalendarUrl(url).href;
    let text;
    try {
      text = await fetchText(normalized);
    } catch (err) {
      throw err instanceof FetchError ? err : new FetchError('calendar_unreachable', err?.message);
    }
    const parsed = parseIcs(text);
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new FetchError('not_a_calendar');
    const conn = repo.addConnection({
      id: randomUUID(), householdId: member.householdId, memberId: member.id, kind: 'ics',
      provider: PROVIDERS.includes(provider) ? provider : 'other',
      label: String(label || parsed.calendarName || 'Calendar').replace(/\s+/g, ' ').trim().slice(0, 60),
      secret: vault.seal(normalized),
    });
    const result = await sync(conn, { notify: false });
    return { connection: repo.getConnection(conn.id), ...result };
  }

  /** A calendar file, read once. */
  function importFile(member, { text, label, filename }) {
    if (!/BEGIN:VCALENDAR/i.test(String(text || ''))) throw new FetchError('not_a_calendar');
    const parsed = parseIcs(text);
    const name = String(label || parsed.calendarName || filename || 'Calendar file').replace(/\s+/g, ' ').trim().slice(0, 60);
    // The same file imported again updates the one already listed.
    const conn = repo.listConnections(member.id).find((c) => c.kind === 'file' && c.label === name)
      || repo.addConnection({ id: randomUUID(), householdId: member.householdId, memberId: member.id, kind: 'file', provider: 'other', label: name });
    const ctx = context(member);
    const list = eventsToProposals(parsed.events, { today: ctx.today, timeZone: ctx.timeZone, members: ctx.members, ownerId: member.id, days: 120, sourceLabel: conn.label });
    const added = store(conn, member, list);
    repo.markConnectionSynced(conn.id, { count: parsed.events.length });
    return { connection: repo.getConnection(conn.id), added, count: parsed.events.length };
  }

  // ---------- Google sign-in ----------

  function googleStart(member, kind, redirectUri) {
    if (!googleOn) throw new FetchError('google_off');
    if (!SCOPES[kind]) throw new FetchError('bad_kind');
    for (const [k, v] of pendingStates) if (v.expires < Date.now()) pendingStates.delete(k);
    const state = randomBytes(24).toString('base64url');
    pendingStates.set(state, { memberId: member.id, kind, redirectUri, expires: Date.now() + STATE_MINUTES * 60_000 });
    const params = new URLSearchParams({
      client_id: google.clientId, redirect_uri: redirectUri, response_type: 'code',
      scope: `openid email ${SCOPES[kind]}`, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
    });
    return `${GOOGLE_AUTH}?${params}`;
  }

  async function googleFinish({ code, state }) {
    const pending = pendingStates.get(String(state || ''));
    pendingStates.delete(String(state || ''));
    if (!pending || pending.expires < Date.now()) throw new FetchError('bad_state');
    const member = repo.getMember(pending.memberId);
    if (!member) throw new FetchError('bad_state');
    const tokens = await fetchJson(GOOGLE_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: String(code || ''), client_id: google.clientId, client_secret: google.clientSecret, redirect_uri: pending.redirectUri, grant_type: 'authorization_code' }).toString(),
    });
    if (!tokens.refresh_token) throw new FetchError('google_no_refresh');
    let account = null;
    try {
      const payload = JSON.parse(Buffer.from(String(tokens.id_token || '').split('.')[1] || '', 'base64url').toString('utf8'));
      account = typeof payload.email === 'string' ? payload.email.slice(0, 120) : null;
    } catch {
      account = null;
    }
    const conn = repo.addConnection({
      id: randomUUID(), householdId: member.householdId, memberId: member.id, kind: pending.kind, provider: 'google',
      label: pending.kind === 'gmail' ? 'Gmail' : 'Google Calendar', account, secret: vault.seal(tokens.refresh_token),
    });
    const result = await sync(conn, { notify: false });
    return { connection: repo.getConnection(conn.id), kind: pending.kind, ...result };
  }

  // ---------- the background loop ----------

  function start(intervalMs = 60_000) {
    const tick = async () => {
      const due = repo.listSyncableConnections().filter((c) => !c.lastSyncAt || Date.parse(c.lastSyncAt) < Date.now() - SYNC_EVERY_MS);
      for (const conn of due.slice(0, 20)) await sync(conn);
      for (const h of repo.listHouseholds()) repo.pruneOldSuggestions(localNow(h.timeZone).date);
    };
    const timer = setInterval(() => tick().catch((err) => log.error?.('[connections] tick failed', err)), intervalMs);
    timer.unref?.();
    return () => clearInterval(timer);
  }

  return { googleOn, sync, addIcs, importFile, googleStart, googleFinish, start };
}
