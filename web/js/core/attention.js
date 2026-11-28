// "Needs attention": the things a calendar shows but nobody notices.
//
//   unowned  - a pickup, appointment or to-do in the coming days that nobody
//              is taking care of
//   clash    - one person is down for two things at the same time
//   waiting  - someone was asked "can you take this?" and has not answered
//
// Shared by the app (the card on Today and the Week ahead screen) and the
// server (the Sunday evening preview), so both always agree.

import { addDays, compareItems, expandItems, timeToMinutes, weekdayOf } from './dates.js';
import { SCHEDULED_KINDS } from './family.js';

// Kinds that need a person. Events (a party, work) can happen without an owner.
const NEEDS_OWNER = ['pickup', 'appointment', 'task'];

// How long something lasts when no end time was given, in minutes.
const DEFAULT_LENGTH = { pickup: 30, appointment: 60, event: 60 };

function span(item) {
  const start = timeToMinutes(item.time);
  const end = item.endTime ? timeToMinutes(item.endTime) : start + (DEFAULT_LENGTH[item.kind] || 60);
  return { start, end };
}

/** Has this occurrence already finished (only matters for today)? */
function isOver(item, today, nowTime) {
  if (item.date !== today || !nowTime) return false;
  if (!item.time) return false;
  return span(item).end <= timeToMinutes(nowTime);
}

/** Is a pending "can you take this?" ask about this occurrence? */
export function askFor(item, date = item.occurrenceDate || item.date) {
  if (!item.askTo) return null;
  if (item.askDate && item.askDate !== date) return null;
  return { to: item.askTo, by: item.askBy, at: item.askAt, note: item.askNote || '', date: item.askDate || null };
}

/**
 * Everything that needs a person's attention between today and today + days - 1.
 * items: what the viewer may see. Returns entries sorted by day and time.
 */
export function findAttention({ items, today, nowTime = null, days = 7 }) {
  const last = addDays(today, days - 1);
  const occurrences = expandItems(items, today, last).filter((i) => i.date && !i.done && !isOver(i, today, nowTime));
  const out = [];

  for (const occ of occurrences) {
    const ask = askFor(occ);
    if (ask) out.push({ type: 'waiting', date: occ.date, items: [occ], memberId: ask.to });
    else if (NEEDS_OWNER.includes(occ.kind) && !occ.responsibleId) out.push({ type: 'unowned', date: occ.date, items: [occ] });
  }

  // Clashes: per day, per person, any two timed things that overlap.
  const byDay = new Map();
  for (const occ of occurrences) {
    if (!SCHEDULED_KINDS.includes(occ.kind) || !occ.time) continue;
    if (!byDay.has(occ.date)) byDay.set(occ.date, []);
    byDay.get(occ.date).push(occ);
  }
  for (const [date, list] of byDay) {
    list.sort(compareItems);
    const seen = new Set();
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const sa = span(a);
        const sb = span(b);
        if (!(sa.start < sb.end && sb.start < sa.end)) continue;
        // A person is busy with an item when they are taking care of it, or it is for them.
        const busy = (it) => new Set([it.responsibleId, ...it.forIds].filter(Boolean));
        const inA = busy(a);
        for (const person of busy(b)) {
          if (!inA.has(person)) continue;
          // Being "for" a pickup while someone else drives is not a clash for the passenger
          // (Emma is picked up from school and then goes to soccer: that is the plan).
          const passengerOnly = (it) => it.kind === 'pickup' && it.responsibleId && it.responsibleId !== person;
          if (passengerOnly(a) || passengerOnly(b)) continue;
          const key = `${a.id}|${b.id}|${person}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ type: 'clash', date, items: [a, b], memberId: person });
          break; // one line per pair of items is enough
        }
      }
    }
  }

  const order = { clash: 0, unowned: 1, waiting: 2 };
  return out.sort((x, y) => (x.date === y.date ? 0 : x.date < y.date ? -1 : 1)
    || compareItems(x.items[0], y.items[0])
    || order[x.type] - order[y.type]);
}

/** A short picture of the coming week: how much is planned, and where the gaps are. */
export function weekSummary({ items, today, days = 7 }) {
  const last = addDays(today, days - 1);
  const occurrences = expandItems(items, today, last).filter((i) => i.date && !i.done);
  const byDay = Array.from({ length: days }, (_, n) => {
    const date = addDays(today, n);
    return { date, weekday: weekdayOf(date), count: occurrences.filter((i) => i.date === date).length };
  });
  const busiest = byDay.reduce((best, d) => (d.count > best.count ? d : best), byDay[0]);
  const attention = findAttention({ items, today, days });
  return {
    total: occurrences.length,
    byDay,
    busiest: busiest && busiest.count > 0 ? busiest : null,
    unowned: attention.filter((a) => a.type === 'unowned').length,
    clashes: attention.filter((a) => a.type === 'clash').length,
    waiting: attention.filter((a) => a.type === 'waiting').length,
  };
}
