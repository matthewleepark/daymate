// "Needs attention" and the week summary (shared by the app and the Sunday preview).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findAttention, weekSummary, askFor } from '../web/js/core/attention.js';
import { cleanPhone, telHref } from '../web/js/core/family.js';

const base = {
  kind: 'event', title: '', date: '2026-11-10', time: null, endTime: null, timeLabel: null, location: null,
  forIds: [], responsibleId: null, remind: 'none', done: false, repeat: 'none', skipDates: [], doneDates: [],
};
const item = (id, fields) => ({ ...base, id, ...fields });

test('unowned: pickups, appointments and to-dos with nobody, never events', () => {
  const items = [
    item('a', { kind: 'pickup', title: 'School pickup', time: '15:15', forIds: ['kai'] }),
    item('b', { kind: 'event', title: 'Movie night', time: '19:00' }),
    item('c', { kind: 'task', title: 'Buy a present', date: '2026-11-12' }),
    item('d', { kind: 'appointment', title: 'Dentist', date: '2026-11-11', time: '09:00', responsibleId: 'pat' }),
    item('e', { kind: 'task', title: 'Next month', date: '2026-12-20' }),
    item('f', { kind: 'task', title: 'Done already', done: true }),
  ];
  const found = findAttention({ items, today: '2026-11-10', days: 7 });
  assert.deepEqual(found.map((a) => [a.type, a.items[0].id]), [['unowned', 'a'], ['unowned', 'c']]);
});

test('something that already finished today is not flagged', () => {
  const items = [item('a', { kind: 'pickup', title: 'Morning drop-off', time: '08:15', forIds: ['kai'] })];
  assert.equal(findAttention({ items, today: '2026-11-10', nowTime: '10:00' }).length, 0);
  assert.equal(findAttention({ items, today: '2026-11-10', nowTime: '08:00' }).length, 1);
});

test('clash: one person down for two overlapping things, but a passenger is not a clash', () => {
  const items = [
    item('work', { title: 'Work', time: '09:00', endTime: '17:00', forIds: ['james'] }),
    item('pick', { kind: 'pickup', title: 'School pickup', time: '15:15', forIds: ['emma'], responsibleId: 'james' }),
    item('soccer', { title: 'Soccer', time: '15:30', endTime: '16:30', forIds: ['emma'], responsibleId: 'sarah' }),
  ];
  const clashes = findAttention({ items, today: '2026-11-10' }).filter((a) => a.type === 'clash');
  // James can't be at work and at the school; Emma riding along to soccer is the plan, not a clash.
  assert.equal(clashes.length, 1);
  assert.equal(clashes[0].memberId, 'james');
  assert.deepEqual(clashes[0].items.map((i) => i.id), ['work', 'pick']);
});

test('things that only touch end-to-start do not clash', () => {
  const items = [
    item('a', { title: 'Piano', time: '16:00', endTime: '17:00', forIds: ['leo'] }),
    item('b', { title: 'Swim', time: '17:00', endTime: '18:00', forIds: ['leo'] }),
  ];
  assert.equal(findAttention({ items, today: '2026-11-10' }).filter((a) => a.type === 'clash').length, 0);
});

test('waiting: an open "can you take this?" shows instead of "unowned", only on the day it is about', () => {
  const weekly = item('w', {
    kind: 'pickup', title: 'Swim pickup', date: '2026-11-10', time: '17:00', repeat: 'weekly', forIds: ['leo'],
    askTo: 'rose', askBy: 'sarah', askDate: '2026-11-17',
  });
  const found = findAttention({ items: [weekly], today: '2026-11-10', days: 14 });
  assert.deepEqual(found.map((a) => [a.type, a.date]), [['unowned', '2026-11-10'], ['waiting', '2026-11-17']]);
  assert.equal(found[1].memberId, 'rose');
  assert.equal(askFor({ ...weekly, occurrenceDate: '2026-11-10' }), null);
  assert.equal(askFor({ ...weekly, occurrenceDate: '2026-11-17' }).to, 'rose');
});

test('week summary counts, finds the busiest day, and repeats count every time', () => {
  const items = [
    item('a', { title: 'Bins', kind: 'task', repeat: 'daily', responsibleId: 'pat' }),
    item('b', { title: 'Party', date: '2026-11-13', time: '14:00' }),
    item('c', { kind: 'pickup', title: 'Pickup', date: '2026-11-13', time: '15:15' }),
  ];
  const s = weekSummary({ items, today: '2026-11-10', days: 7 });
  assert.equal(s.total, 9);
  assert.equal(s.busiest.date, '2026-11-13');
  assert.equal(s.unowned, 1);
  assert.equal(s.byDay.length, 7);
});

test('phone numbers: tidy ones are kept, nonsense is refused', () => {
  assert.equal(cleanPhone(' +1 (555) 123-4567 '), '+1 (555) 123-4567');
  assert.equal(cleanPhone('612 345 678'), '612 345 678');
  assert.equal(cleanPhone('call me'), null);
  assert.equal(cleanPhone('12'), null);
  assert.equal(cleanPhone('1'.repeat(30)), null);
  assert.equal(telHref('+1 (555) 123-4567'), 'tel:+15551234567');
});
