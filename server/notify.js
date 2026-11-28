// The reminder scheduler.
//
// Once a minute it asks, for every family: "what is due right now, in this
// family's own time zone, and who should hear about it?" Then it sends one
// push per person and writes the notification's key to sent_notifications,
// so a restart or a slow minute never sends the same reminder twice.
//
// Rules (from the product blueprint, section 8):
//   - The daily check-in goes to everyone who turned reminders on, at the
//     family's check-in time, and only says what that person may see.
//   - An item reminder goes to the person responsible; if nobody is, to the
//     people it is for; if nobody is, to the parents. Never to everyone.
//   - Reminder timing: atTime, before30 (30 minutes before), morningOf (at
//     the check-in time), dayBefore (the evening before, 18:00).
//   - Sunday at 19:00 the parents get a preview of the week ahead: how much is
//     planned, what has nobody taking care of it, and any clashes.

import { expandItems, addDays, minutesToTime, timeToMinutes, compareItems, weekdayOf } from '../web/js/core/dates.js';
import { weekSummary } from '../web/js/core/attention.js';
import { SCHEDULED_KINDS, TODO_KINDS } from '../web/js/core/family.js';
import { canSeeItem } from './permissions.js';
import { buildCheckIn } from '../web/js/core/checkin.js';
import { notificationText } from './notify-text.js';

const CATCH_UP_MINUTES = 10; // after a restart, send anything due in the last 10 minutes
export const WEEK_PREVIEW_TIME = '19:00'; // Sunday evening, family's local time

/** "YYYY-MM-DD" and "HH:MM" for a moment in a given IANA time zone. */
export function localNow(timeZone, now = new Date()) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(now);
  } catch {
    return localNow('UTC', now);
  }
  const get = (type) => parts.find((p) => p.type === type).value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

/** When (date + time) each reminder for an occurrence should fire. */
export function reminderMoment(item, checkinTime) {
  if (!item.date) return null;
  switch (item.remind) {
    case 'atTime':
      return item.time ? { date: item.date, time: item.time } : { date: item.date, time: checkinTime };
    case 'before30':
      return item.time ? { date: item.date, time: minutesToTime(timeToMinutes(item.time) - 30) } : { date: item.date, time: checkinTime };
    case 'morningOf':
      return { date: item.date, time: checkinTime };
    case 'dayBefore':
      return { date: addDays(item.date, -1), time: '18:00' };
    default:
      return null;
  }
}

/** Who should hear about this item. */
export function recipientsFor(item, members) {
  if (item.responsibleId) return members.filter((m) => m.id === item.responsibleId);
  if (item.forIds.length) return members.filter((m) => item.forIds.includes(m.id));
  return members.filter((m) => m.isManager);
}

/** Is `moment` inside the window (now - CATCH_UP_MINUTES, now]? Same day only. */
function isDue(moment, today, nowTime) {
  if (!moment || moment.date !== today) return false;
  const due = timeToMinutes(moment.time);
  const now = timeToMinutes(nowTime);
  return due <= now && due > now - CATCH_UP_MINUTES;
}

/**
 * Work out everything due for one household right now. Pure: no sending,
 * no database writes, so it is easy to test.
 */
export function dueNotifications({ household, members, items, today, nowTime }) {
  const out = [];
  const lang = household.language || 'en';

  // 1. The daily check-in
  if (isDue({ date: today, time: household.checkinTime }, today, nowTime)) {
    for (const m of members) {
      const visible = items.filter((it) => canSeeItem(m, it));
      const ci = buildCheckIn({ items: expandItems(visible, today, addDays(today, 1)), today, now: nowTime });
      out.push({
        key: `checkin|${m.id}|${today}`,
        memberId: m.id,
        payload: notificationText(lang, 'checkin', { checkIn: ci, members, today }),
      });
    }
  }

  // 2. Sunday evening: the week ahead, for the people who run the family
  if (weekdayOf(today) === 0 && isDue({ date: today, time: WEEK_PREVIEW_TIME }, today, nowTime)) {
    for (const m of members.filter((x) => x.isManager)) {
      const visible = items.filter((it) => canSeeItem(m, it));
      const summary = weekSummary({ items: visible, today: addDays(today, 1), days: 7 });
      if (summary.total === 0) continue;
      out.push({
        key: `week|${m.id}|${today}`,
        memberId: m.id,
        payload: notificationText(lang, 'week', { summary, members, today }),
      });
    }
  }

  // 3. Item reminders (today's and tomorrow's occurrences can fire today)
  const occurrences = expandItems(items.filter((it) => it.remind && it.remind !== 'none'), today, addDays(today, 1));
  for (const occ of occurrences) {
    if (occ.done) continue;
    const moment = reminderMoment(occ, household.checkinTime);
    if (!isDue(moment, today, nowTime)) continue;
    for (const m of recipientsFor(occ, members)) {
      if (!canSeeItem(m, occ)) continue;
      out.push({
        key: `item|${occ.id}|${occ.date}|${occ.remind}|${m.id}`,
        memberId: m.id,
        payload: notificationText(lang, 'item', { item: occ, members }),
      });
    }
  }
  return out;
}

/** Start the once-a-minute loop. Returns a stop() function. */
export function startScheduler({ repo, pusher, log = console, intervalMs = 60_000 }) {
  if (!pusher.enabled) return () => {};

  async function tick() {
    try {
      for (const household of repo.listHouseholds()) {
        const members = repo.listMembers(household.id).filter((m) => repo.hasPushSubscription(m.id));
        if (!members.length) continue;
        const { date: today, time: nowTime } = localNow(household.timeZone);
        const items = repo.listItems(household.id).sort(compareItems);
        for (const due of dueNotifications({ household, members, items, today, nowTime })) {
          if (repo.wasSent(due.key)) continue;
          repo.markSent(due.key); // mark first, so a crash mid-send never double-sends
          await pusher.sendToMember(due.memberId, due.payload);
        }
      }
      // Keep the log small: two days is plenty for de-duplication.
      repo.pruneSent(new Date(Date.now() - 2 * 86400_000).toISOString());
    } catch (err) {
      log.error('[notify] tick failed', err);
    }
  }

  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  tick();
  return () => clearInterval(timer);
}

export { SCHEDULED_KINDS, TODO_KINDS };
