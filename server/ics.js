// Calendar feed (iCalendar / RFC 5545).
//
// Each family member can get a private URL. Pasting it into Apple Calendar,
// Google Calendar or Outlook as a "subscribed calendar" shows Daymate's plans
// next to everything else, and it updates by itself. It is one-way (Daymate
// -> calendar) on purpose: nothing a calendar app does can damage the family
// plan, and the family keeps one place to edit.
//
// We write the format by hand because the subset we need is small:
// VEVENT with DTSTART/DTEND in the family's time zone, RRULE for weekly /
// daily repeats, EXDATE for skipped days, and all-day events for things
// without a time.

import { addDays } from '../web/js/core/dates.js';

const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const compact = (iso) => iso.replace(/-/g, '');
const stamp = (iso, hhmm) => `${compact(iso)}T${hhmm.replace(':', '')}00`;

/** Fold lines longer than 75 octets, as the RFC requires. */
function fold(line) {
  const out = [];
  let rest = line;
  while (Buffer.byteLength(rest, 'utf8') > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut), 'utf8') > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join('\r\n');
}

function rrule(item) {
  if (!item.repeat || item.repeat === 'none') return '';
  const until = item.repeatUntil ? `;UNTIL=${compact(item.repeatUntil)}T235959` : '';
  if (item.repeat === 'daily') return `RRULE:FREQ=DAILY${until}`;
  if (item.repeat === 'weekdays') return `RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR${until}`;
  return `RRULE:FREQ=WEEKLY${until}`;
}

function kindLabel(kind, lang) {
  const en = { appointment: 'Appointment', event: '', task: 'To do', reminder: 'Remember', pickup: 'Pickup' };
  const es = { appointment: 'Cita', event: '', task: 'Por hacer', reminder: 'Recordar', pickup: 'Recogida' };
  const ko = { appointment: '예약', event: '', task: '할 일', reminder: '기억할 일', pickup: '픽업' };
  return ({ es, ko }[lang] || en)[kind] || '';
}

/**
 * @param {object} p
 * @param {object} p.household  { name, timeZone, language }
 * @param {object[]} p.items    items the viewer is allowed to see
 * @param {object[]} p.members
 * @param {string} p.calendarName
 */
export function buildCalendar({ household, items, members, calendarName }) {
  const tz = household.timeZone || 'UTC';
  const lang = household.language || 'en';
  const nameOf = (id) => members.find((m) => m.id === id)?.name;
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Daymate//Family plan//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(calendarName)}`,
    `X-WR-TIMEZONE:${tz}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];

  for (const item of items) {
    if (!item.date) continue;
    const label = kindLabel(item.kind, lang);
    const summary = label ? `${label}: ${item.title}` : item.title;
    const who = [...new Set([...item.forIds, item.responsibleId].filter(Boolean))].map(nameOf).filter(Boolean);
    const description = [
      who.length ? who.join(', ') : '',
      item.responsibleId ? `${({ es: 'Se encarga', ko: '맡은 사람' })[lang] || 'Taking care of it'}: ${nameOf(item.responsibleId) || ''}` : '',
      item.notes || '',
    ].filter(Boolean).join('\n');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${item.id}@daymate`);
    lines.push(`DTSTAMP:${now}`);
    if (item.time) {
      const end = item.endTime || (item.kind === 'pickup' ? addMinutes(item.time, 15) : addMinutes(item.time, 60));
      lines.push(`DTSTART;TZID=${tz}:${stamp(item.date, item.time)}`);
      lines.push(`DTEND;TZID=${tz}:${stamp(item.date, end)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compact(item.date)}`);
      lines.push(`DTEND;VALUE=DATE:${compact(addDays(item.date, 1))}`);
    }
    const rule = rrule(item);
    if (rule) lines.push(rule);
    for (const skip of item.skipDates || []) {
      lines.push(item.time ? `EXDATE;TZID=${tz}:${stamp(skip, item.time)}` : `EXDATE;VALUE=DATE:${compact(skip)}`);
    }
    lines.push(`SUMMARY:${esc(summary)}`);
    if (item.location) lines.push(`LOCATION:${esc(item.location)}`);
    if (description) lines.push(`DESCRIPTION:${esc(description)}`);
    if (item.done && (!item.repeat || item.repeat === 'none')) lines.push('STATUS:CANCELLED');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

function addMinutes(hhmm, n) {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.min(h * 60 + m + n, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
