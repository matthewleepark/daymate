// Date helpers shared by the browser and the server.
//
// Daymate stores a day as a plain "YYYY-MM-DD" string and a time as "HH:MM"
// (24-hour), both in the family's own local time. Plain strings avoid the
// classic bug where a Friday event turns into Thursday because a server in
// another time zone converted it.

export function pad(n) {
  return String(n).padStart(2, '0');
}

export function toISODate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(now = new Date()) {
  return toISODate(now);
}

export function nowHHMM(now = new Date()) {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function addDays(iso, n) {
  const d = fromISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayOf(iso) {
  return fromISODate(iso).getDay();
}

/** Whole days from a to b (b - a). Rounding absorbs daylight-saving hours. */
export function daysBetween(a, b) {
  return Math.round((fromISODate(b) - fromISODate(a)) / 86400000);
}

export function isValidISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function isValidTime(s) {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function timeToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(total) {
  const m = ((total % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** First day of the week containing iso. firstDay: 0 = Sunday, 1 = Monday ... */
export function startOfWeek(iso, firstDay = 0) {
  const diff = (weekdayOf(iso) - firstDay + 7) % 7;
  return addDays(iso, -diff);
}

// Rough order for vague times, so "after school" sorts after a 2:00 PM event.
const LABEL_MINUTES = {
  morning: 9 * 60,
  beforeSchool: 7 * 60 + 30,
  beforeWork: 7 * 60 + 30,
  lunch: 12 * 60,
  afternoon: 14 * 60,
  afterSchool: 15 * 60 + 15,
  afterWork: 17 * 60 + 30,
  dinner: 18 * 60,
  evening: 18 * 60 + 30,
  tonight: 19 * 60,
  bedtime: 20 * 60,
};

/** Sort key for an item inside one day: all-day first, then by time. */
export function itemMinutes(item) {
  if (item.time) return timeToMinutes(item.time);
  if (item.timeLabel && LABEL_MINUTES[item.timeLabel] != null) return LABEL_MINUTES[item.timeLabel];
  return -1;
}

export function compareItems(a, b) {
  const da = a.date || '9999-12-31';
  const db = b.date || '9999-12-31';
  if (da !== db) return da < db ? -1 : 1;
  const ma = itemMinutes(a);
  const mb = itemMinutes(b);
  if (ma !== mb) return ma - mb;
  return a.title.localeCompare(b.title);
}
