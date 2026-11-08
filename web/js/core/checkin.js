// The Family Check-In: a short, calm summary of the day.
//
// Returns structured lines (not finished sentences) so each language can
// phrase them naturally. Kept to at most four lines on purpose: the check-in
// should not repeat the whole calendar.

import { addDays, compareItems } from './dates.js';
import { SCHEDULED_KINDS, TODO_KINDS } from './family.js';

export function buildCheckIn({ items, today, now }) {
  const evening = now >= '17:00';
  const day = evening ? addDays(today, 1) : today;

  const scheduled = items
    .filter((i) => i.date === day && SCHEDULED_KINDS.includes(i.kind))
    .sort(compareItems);
  const openTodos = items
    .filter((i) => TODO_KINDS.includes(i.kind) && !i.done && i.date && i.date <= day)
    .sort(compareItems);

  const lines = [{ type: 'count', n: scheduled.length, evening }];
  const upcoming = evening ? scheduled : scheduled.filter((i) => i.time ? i.time > now : i.timeLabel);

  const next = upcoming.find((i) => i.kind !== 'pickup') || upcoming[0];
  if (next) lines.push({ type: 'event', item: next });

  const pickup = upcoming.find((i) => i.kind === 'pickup' && i.responsibleId && (i.time || i.timeLabel) && i !== next);
  if (pickup) lines.push({ type: 'pickup', item: pickup });

  const reminder = openTodos.find((i) => i.kind === 'reminder');
  if (reminder) lines.push({ type: 'remember', item: reminder });

  const task = openTodos.find((i) => i.kind === 'task');
  if (task && lines.length < 4) lines.push({ type: 'task', item: task });

  return { evening, day, lines: lines.slice(0, 4) };
}
