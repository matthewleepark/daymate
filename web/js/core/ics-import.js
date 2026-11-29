// Reading calendars from other apps (iCalendar / .ics), shared by the server
// (calendar links, Google) and the app (importing a file in preview mode).
//
// Google Calendar, Apple iCloud, Outlook, school websites and sports apps all
// publish this same format, which is why one reader covers "any calendar".
//
// What we read: VEVENT with SUMMARY, LOCATION, DTSTART/DTEND (UTC, TZID or
// all-day), simple RRULEs, EXDATE and CANCELLED status. What we produce:
// Daymate proposals in the family's own time zone, never saved on their own:
// the family confirms each one.

import { addDays, isValidISODate, pad, weekdayOf } from './dates.js';
import { buildProposal, understandText } from './understand.js';

// ---------- parsing ----------

/** Unfold folded lines (RFC 5545 3.1) and split into content lines. */
function contentLines(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter(Boolean);
}

function unescapeText(v) {
  return v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
}

/** "DTSTART;TZID=Europe/Madrid:20261204T150000" -> { name, params, value } */
function parseLine(line) {
  const colon = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [name, ...rawParams] = head.split(';');
  const params = {};
  for (const p of rawParams) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value };
}

/** A date-time value: { date, time|null, utc, tz } */
function parseWhen(value, params) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (!isValidISODate(date)) return null;
  if (!m[4] || params.VALUE === 'DATE') return { date, time: null, utc: false, tz: null };
  return { date, time: `${m[4]}:${m[5]}`, utc: Boolean(m[7]), tz: params.TZID || null };
}

/** Parse a calendar file into plain events. Never throws on junk: bad events are skipped. */
export function parseIcs(text, { maxEvents = 2000 } = {}) {
  const events = [];
  let ev = null;
  let calendarName = '';
  let depth = 0;
  for (const raw of contentLines(text)) {
    const line = parseLine(raw);
    if (!line) continue;
    if (line.name === 'BEGIN') {
      if (line.value === 'VEVENT') ev = { exdates: [] };
      else if (ev) depth++;
      continue;
    }
    if (line.name === 'END') {
      if (line.value === 'VEVENT' && ev) {
        if (ev.start && ev.summary !== undefined && events.length < maxEvents) events.push(ev);
        ev = null;
        depth = 0;
      } else if (ev && depth > 0) depth--;
      continue;
    }
    if (!ev) {
      if (line.name === 'X-WR-CALNAME') calendarName = unescapeText(line.value);
      continue;
    }
    if (depth > 0) continue; // inside VALARM etc.
    switch (line.name) {
      case 'UID': ev.uid = line.value.trim(); break;
      case 'SUMMARY': ev.summary = unescapeText(line.value).slice(0, 200); break;
      case 'LOCATION': ev.location = unescapeText(line.value).split('\n')[0].slice(0, 120); break;
      case 'DESCRIPTION': ev.description = unescapeText(line.value).slice(0, 500); break;
      case 'DTSTART': ev.start = parseWhen(line.value, line.params); break;
      case 'DTEND': ev.end = parseWhen(line.value, line.params); break;
      case 'RRULE': ev.rrule = Object.fromEntries(line.value.split(';').map((kv) => kv.split('=')).filter((kv) => kv.length === 2).map(([k, v]) => [k.toUpperCase(), v])); break;
      case 'EXDATE': for (const v of line.value.split(',')) { const w = parseWhen(v, line.params); if (w) ev.exdates.push(w); } break;
      case 'STATUS': ev.status = line.value.trim().toUpperCase(); break;
      case 'RECURRENCE-ID': ev.recurrenceId = parseWhen(line.value, line.params); break;
      default: break;
    }
  }
  return { calendarName, events };
}

// ---------- time zones (no library: Intl does the work) ----------

function zoneParts(ms, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (t) => parts.find((p) => p.type === t).value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

function safeZone(tz, fallback) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return fallback;
  }
}

/** Wall-clock time in one zone -> milliseconds (UTC). Two passes handle DST edges. */
function wallToUtc(date, time, timeZone) {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const target = Date.UTC(y, mo - 1, d, h, mi);
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const p = zoneParts(guess, timeZone);
    const [py, pmo, pd] = p.date.split('-').map(Number);
    const [ph, pmi] = p.time.split(':').map(Number);
    guess += target - Date.UTC(py, pmo - 1, pd, ph, pmi);
  }
  return guess;
}

/** An event time in the family's zone: { date, time|null }. */
export function toFamilyTime(when, familyZone) {
  if (!when) return null;
  if (!when.time) return { date: when.date, time: null };
  const zone = safeZone(familyZone, 'UTC');
  if (when.utc) return zoneParts(wallToUtc(when.date, when.time, 'UTC'), zone);
  if (when.tz) {
    const from = safeZone(when.tz, zone);
    if (from === zone) return { date: when.date, time: when.time };
    return zoneParts(wallToUtc(when.date, when.time, from), zone);
  }
  return { date: when.date, time: when.time }; // floating time: the family's own clock
}

// ---------- repeats ----------

const BYDAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

/**
 * Daymate repeats are daily, weekdays and weekly. Map a rule onto one of them,
 * or return null (then only upcoming single dates are suggested).
 */
function mapRule(rrule, startDate) {
  if (!rrule) return { repeat: 'none' };
  const interval = Number(rrule.INTERVAL || 1);
  if (interval !== 1 || rrule.COUNT) return null;
  const until = rrule.UNTIL ? `${rrule.UNTIL.slice(0, 4)}-${rrule.UNTIL.slice(4, 6)}-${rrule.UNTIL.slice(6, 8)}` : null;
  const days = (rrule.BYDAY || '').split(',').filter(Boolean).map((d) => BYDAY[d.slice(-2)]);
  if (rrule.FREQ === 'DAILY' && !rrule.BYDAY) return { repeat: 'daily', until };
  if (rrule.FREQ === 'WEEKLY') {
    if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return { repeat: 'weekdays', until };
    if (days.length === 0 || (days.length === 1 && days[0] === weekdayOf(startDate))) return { repeat: 'weekly', until };
  }
  return null;
}

// ---------- events -> proposals ----------

/**
 * Turn calendar events into Daymate proposals for the coming days.
 * ctx: { today, timeZone, members, ownerId, days = 60, sourceLabel }
 * Returns [{ key, proposal }]; key is stable, so the same event is never suggested twice.
 */
export function eventsToProposals(events, ctx) {
  const { today, timeZone, members = [], ownerId = null, days = 60, sourceLabel = '' } = ctx;
  const last = addDays(today, days);
  const out = [];
  for (const ev of events) {
    if (ev.status === 'CANCELLED' || ev.recurrenceId) continue;
    if (String(ev.uid || '').endsWith('@daymate')) continue; // our own feed, subscribed back
    const start = toFamilyTime(ev.start, timeZone);
    if (!start) continue;
    let end = toFamilyTime(ev.end, timeZone);
    const rule = mapRule(ev.rrule, start.date);
    let date = start.date;
    let repeat = 'none';
    let repeatUntil = null;
    if (ev.rrule && rule && rule.repeat !== 'none') {
      if (rule.until && rule.until < today) continue;
      repeat = rule.repeat;
      repeatUntil = rule.until;
    } else if (ev.rrule && !rule) {
      // A rule Daymate can't express: suggest only if it starts soon, as a single date.
      if (date < today) continue;
    }
    if (repeat === 'none' && (date < today || date > last)) continue;
    if (repeat !== 'none' && date > last) continue;

    // All-day events end on the next day by convention; multi-day ones keep just the start.
    if (!start.time) end = null;
    const summary = ev.summary || '';
    // Let the sentence reader spot people and the kind ("Emma dentist" -> appointment for Emma).
    const guess = understandText(summary, { today, members, meId: ownerId });
    const forIds = guess.forIds.length ? guess.forIds : ownerId ? [ownerId] : [];
    const proposal = buildProposal({
      kind: guess.kind,
      title: summary.trim() || guess.title,
      date,
      time: start.time,
      endTime: end && end.date === start.date ? end.time : null,
      location: ev.location || null,
      forIds,
      responsibleId: guess.responsibleId,
      repeat,
      repeatUntil,
      skipDates: repeat !== 'none' ? ev.exdates.map((x) => toFamilyTime(x, timeZone)?.date).filter(Boolean) : [],
    }, { members, source: 'calendar', evidence: sourceLabel ? `${sourceLabel}: ${summary}` : summary, original: summary });
    proposal.questions = []; // a calendar already said when; the family just confirms
    out.push({ key: `${ev.uid || `${summary}|${ev.start.date}`}|${date}`, proposal });
  }
  return out.sort((a, b) => (a.proposal.date < b.proposal.date ? -1 : a.proposal.date > b.proposal.date ? 1 : 0)).slice(0, 300);
}

/** Is this proposal already in the family plan (same title, day and time)? */
export function alreadyPlanned(proposal, items) {
  const title = proposal.title.trim().toLowerCase();
  return items.some((it) => it.title.trim().toLowerCase() === title && it.date === proposal.date && (it.time || null) === (proposal.time || null));
}

export { pad };
