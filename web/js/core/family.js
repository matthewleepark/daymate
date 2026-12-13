// Family vocabulary shared by the browser and the server.

import { isValidISODate, isValidTime } from './dates.js';

export const ROLES = ['parent', 'child', 'grandparent', 'caregiver', 'other'];

export const COLORS = ['sage', 'sky', 'rose', 'butter', 'lilac', 'sand'];

// What a person can see, in plain words:
//   everything - the whole family plan (parents)
//   helper     - pickups plus anything they are part of (grandparents, sitters)
//   own        - only the things they are part of (kids)
export const ACCESS = ['everything', 'helper', 'own'];

export const KINDS = ['appointment', 'event', 'task', 'reminder', 'pickup'];

// Vague times people actually say. Stored as keys and translated in the UI.
export const TIME_LABELS = [
  'morning', 'afternoon', 'evening', 'tonight',
  'beforeSchool', 'afterSchool', 'beforeWork', 'afterWork',
  'lunch', 'dinner', 'bedtime',
];

// When to send a notification for an item.
export const REMIND = ['none', 'atTime', 'before30', 'morningOf', 'dayBefore'];

// How an item repeats. Weekly means "same weekday as the first date".
export const REPEAT = ['none', 'daily', 'weekdays', 'weekly'];

// Kinds that happen at a time and place (shown in the schedule).
export const SCHEDULED_KINDS = ['appointment', 'event', 'pickup'];
// Kinds that are things to do or remember (shown in Reminders).
export const TODO_KINDS = ['task', 'reminder'];

// What the person doing a pickup can tell the family, in order.
export const PICKUP_STATUS = ['onway', 'here', 'done'];

/** A phone number people can tap to call: digits and + ( ) - . spaces, 25 characters at most. */
export function cleanPhone(value) {
  if (typeof value !== 'string') return null;
  const v = value.replace(/\s+/g, ' ').trim();
  if (!v || v.length > 25 || !/^\+?[\d\s().-]{3,}$/.test(v) || !/\d{3}/.test(v.replace(/\D/g, ''))) return null;
  return v;
}

/** The number to put in a tel: link. */
export function telHref(phone) {
  return `tel:${String(phone || '').replace(/[^\d+]/g, '')}`;
}

/** Managers (parents who see everything) run the family. Always derived, never stored by hand. */
export function isManagerFor(role, access) {
  return role === 'parent' && access === 'everything';
}

export function defaultAccess(role) {
  if (role === 'parent') return 'everything';
  if (role === 'child') return 'own';
  return 'helper';
}

/** Pick the color used least so far, so everyone looks different. */
export function nextColor(members) {
  const counts = new Map(COLORS.map((c) => [c, 0]));
  for (const m of members) if (counts.has(m.color)) counts.set(m.color, counts.get(m.color) + 1);
  let best = COLORS[0];
  for (const c of COLORS) if (counts.get(c) < counts.get(best)) best = c;
  return best;
}

export function initials(name) {
  const words = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = [...words[0]][0] || '?';
  const second = words.length > 1 ? [...words[words.length - 1]][0] : '';
  return (first + second).toUpperCase();
}

function cleanString(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Turn untrusted input (from a form, a request body or the AI) into a valid
 * item. Unknown people are dropped, bad dates become null, and so on.
 */
export function sanitizeItem(input, memberIds) {
  const ids = memberIds instanceof Set ? memberIds : new Set(memberIds);
  const kind = KINDS.includes(input.kind) ? input.kind : 'event';
  const time = isValidTime(input.time) ? input.time : null;
  const endTime = time && isValidTime(input.endTime) && input.endTime > time ? input.endTime : null;
  const dateList = (v) => (Array.isArray(v) ? [...new Set(v.filter(isValidISODate))].sort() : []);
  const repeat = REPEAT.includes(input.repeat) ? input.repeat : 'none';
  const forIds = Array.isArray(input.forIds)
    ? [...new Set(input.forIds.filter((id) => typeof id === 'string' && ids.has(id)))]
    : [];
  return {
    kind,
    title: cleanString(input.title, 120),
    date: isValidISODate(input.date) ? input.date : null,
    time,
    endTime,
    timeLabel: !time && TIME_LABELS.includes(input.timeLabel) ? input.timeLabel : null,
    location: cleanString(input.location, 120) || null,
    forIds,
    responsibleId: typeof input.responsibleId === 'string' && ids.has(input.responsibleId) ? input.responsibleId : null,
    remind: REMIND.includes(input.remind) ? input.remind : 'none',
    notes: cleanString(input.notes, 500) || null,
    repeat,
    repeatUntil: repeat !== 'none' && isValidISODate(input.repeatUntil) ? input.repeatUntil : null,
    skipDates: repeat !== 'none' ? dateList(input.skipDates) : [],
    doneDates: repeat !== 'none' ? dateList(input.doneDates) : [],
  };
}

/** Problems that stop an item from being saved, as message keys. */
export function itemProblems(item) {
  const problems = [];
  if (!item.title) problems.push('title');
  if (SCHEDULED_KINDS.includes(item.kind) && !item.date) problems.push('date');
  if (item.repeat && item.repeat !== 'none' && !item.date) problems.push('date');
  return problems;
}
