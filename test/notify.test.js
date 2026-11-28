import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localNow, reminderMoment, recipientsFor, dueNotifications } from '../server/notify.js';
import { notificationText } from '../server/notify-text.js';
import { buildCalendar } from '../server/ics.js';

const members = [
  { id: 'p', name: 'Pat', role: 'parent', access: 'everything', isManager: true },
  { id: 'g', name: 'June', role: 'grandparent', access: 'helper', isManager: false },
  { id: 'k', name: 'Kai', role: 'child', access: 'own', isManager: false },
];
const household = { id: 'h', name: 'Testers', checkinTime: '07:30', timeZone: 'America/Los_Angeles', language: 'en' };
const item = (f) => ({ id: 'i1', kind: 'pickup', title: 'School pickup', date: '2026-11-10', time: '15:15', endTime: null, timeLabel: null,
  location: null, forIds: ['k'], responsibleId: 'g', remind: 'before30', done: false, repeat: 'none', skipDates: [], doneDates: [], createdBy: 'p', ...f });

test('localNow gives the date and time in the family time zone', () => {
  const at = new Date('2026-11-10T07:05:00Z'); // 23:05 the night before in Los Angeles
  assert.deepEqual(localNow('America/Los_Angeles', at), { date: '2026-11-09', time: '23:05' });
  assert.deepEqual(localNow('Europe/Madrid', at), { date: '2026-11-10', time: '08:05' });
  assert.deepEqual(localNow('Not/AZone', at), localNow('UTC', at));
});

test('reminder moments follow the blueprint', () => {
  assert.deepEqual(reminderMoment(item({ remind: 'before30' }), '07:30'), { date: '2026-11-10', time: '14:45' });
  assert.deepEqual(reminderMoment(item({ remind: 'atTime' }), '07:30'), { date: '2026-11-10', time: '15:15' });
  assert.deepEqual(reminderMoment(item({ remind: 'morningOf' }), '07:30'), { date: '2026-11-10', time: '07:30' });
  assert.deepEqual(reminderMoment(item({ remind: 'dayBefore' }), '07:30'), { date: '2026-11-09', time: '18:00' });
  assert.deepEqual(reminderMoment(item({ remind: 'atTime', time: null }), '07:30'), { date: '2026-11-10', time: '07:30' });
  assert.equal(reminderMoment(item({ remind: 'none' }), '07:30'), null);
});

test('reminders go to the responsible person, else the people it is for, else the parents', () => {
  assert.deepEqual(recipientsFor(item(), members).map((m) => m.id), ['g']);
  assert.deepEqual(recipientsFor(item({ responsibleId: null }), members).map((m) => m.id), ['k']);
  assert.deepEqual(recipientsFor(item({ responsibleId: null, forIds: [] }), members).map((m) => m.id), ['p']);
});

test('what is due right now: check-in and item reminders, never twice, only to people who may see them', () => {
  const items = [
    item(),
    item({ id: 'i2', kind: 'appointment', title: 'Dentist', time: '09:00', forIds: ['k'], responsibleId: null, remind: 'atTime' }),
    item({ id: 'i3', kind: 'reminder', title: 'Weekly form', date: '2026-11-03', repeat: 'weekly', remind: 'morningOf', forIds: ['k'], responsibleId: 'p', doneDates: ['2026-11-10'] }),
  ];
  // 07:30: the check-in for everyone with a device, and "morning of" reminders (i3 is done today, so not sent)
  const morning = dueNotifications({ household, members, items, today: '2026-11-10', nowTime: '07:30' });
  assert.deepEqual(morning.map((d) => d.key).sort(), ['checkin|g|2026-11-10', 'checkin|k|2026-11-10', 'checkin|p|2026-11-10']);
  const kidCheckin = morning.find((d) => d.memberId === 'k');
  assert.match(kidCheckin.payload.body, /2 things scheduled today/);
  const grandmaCheckin = morning.find((d) => d.memberId === 'g');
  assert.match(grandmaCheckin.payload.body, /1 thing scheduled today/, 'grandma only hears about her pickup');

  // 14:47: the pickup reminder (due 14:45) is inside the catch-up window and goes to June only
  const afternoon = dueNotifications({ household, members, items, today: '2026-11-10', nowTime: '14:47' });
  assert.deepEqual(afternoon.map((d) => [d.key, d.memberId]), [['item|i1|2026-11-10|before30|g', 'g']]);
  assert.equal(afternoon[0].payload.title, 'Pickup');
  assert.match(afternoon[0].payload.body, /School pickup · at 3:15 PM for Kai/);

  // 15:00: nothing is due any more (outside the 10 minute window)
  assert.deepEqual(dueNotifications({ household, members, items, today: '2026-11-10', nowTime: '15:00' }), []);
});

test('notification text is available in Spanish', () => {
  const text = notificationText('es', 'item', { item: item({ remind: 'atTime' }), members });
  assert.equal(text.title, 'Recogida');
  assert.match(text.body, /a las 15:15/);
});

test('the calendar feed is valid iCalendar with repeats, skipped days and folded lines', () => {
  const ics = buildCalendar({
    household, members, calendarName: 'Testers · Daymate',
    items: [
      item({ repeat: 'weekly', repeatUntil: '2026-12-31', skipDates: ['2026-11-24'] }),
      item({ id: 'i9', kind: 'task', title: 'A'.repeat(120), time: null, date: '2026-11-12', responsibleId: 'p', forIds: [] }),
    ],
  });
  const lines = ics.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines.at(-2), 'END:VCALENDAR');
  assert.ok(lines.every((l) => Buffer.byteLength(l, 'utf8') <= 75), 'lines are folded to 75 octets');
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY;UNTIL=20261231T235959'));
  assert.ok(ics.includes('EXDATE;TZID=America/Los_Angeles:20261124T151500'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261112'), 'items without a time are all-day');
  assert.ok(ics.includes('UID:i1@daymate'));
});

test('Sunday 19:00: the parents get the week ahead, with what needs someone', () => {
  const sunday = '2026-11-15';
  const items = [
    item({ id: 'w1', date: '2026-11-16', responsibleId: null, remind: 'none' }), // Monday pickup, nobody
    item({ id: 'w2', kind: 'event', title: 'Party', date: '2026-11-19', time: '14:00', remind: 'none', responsibleId: null }),
    item({ id: 'w3', kind: 'event', title: 'Swim', date: '2026-11-19', time: '17:00', remind: 'none', responsibleId: 'p' }),
  ];
  const due = dueNotifications({ household, members, items, today: sunday, nowTime: '19:02' });
  const week = due.filter((d) => d.key.startsWith('week|'));
  assert.deepEqual(week.map((d) => d.memberId), ['p'], 'only the parents');
  assert.equal(week[0].payload.title, 'The week ahead');
  assert.match(week[0].payload.body, /3 things planned\. 1 needs someone to take care of it\. Busiest day: Thursday\./);
  assert.equal(week[0].payload.url, '#/week');
  // Not on other days, and not at other times.
  assert.equal(dueNotifications({ household, members, items, today: '2026-11-16', nowTime: '19:02' }).filter((d) => d.key.startsWith('week|')).length, 0);
  assert.equal(dueNotifications({ household, members, items, today: sunday, nowTime: '18:30' }).filter((d) => d.key.startsWith('week|')).length, 0);
  const es = notificationText('es', 'week', { summary: { total: 2, unowned: 0, clashes: 0, busiest: { date: '2026-11-19', count: 2 } }, members, today: sunday });
  assert.match(es.body, /2 cosas planeadas\. Todo tiene a alguien\. Día más ocupado: jueves\./);
});
