import { test } from 'node:test';
import assert from 'node:assert/strict';
import { understandText, openQuestions } from '../web/js/core/understand.js';

// Sunday, November 8, 2026
const today = '2026-11-08';
const members = [
  { id: 'sarah', name: 'Sarah', role: 'parent' },
  { id: 'james', name: 'James', role: 'parent' },
  { id: 'emma', name: 'Emma', role: 'child' },
  { id: 'leo', name: 'Leo', role: 'child' },
  { id: 'rose', name: 'Grandma Rose', role: 'grandparent' },
];
const ctx = { today, members, meId: 'sarah', locale: 'en-US' };
const read = (text, extra = {}) => understandText(text, { ...ctx, ...extra });

test('blueprint example: soccer practice is Tuesday at 4:30', () => {
  const p = read('Soccer practice is Tuesday at 4:30.');
  assert.equal(p.kind, 'event');
  assert.equal(p.title, 'Soccer practice');
  assert.equal(p.date, '2026-11-10');
  assert.equal(p.time, '16:30');
  assert.ok(p.guessed.includes('time'), 'no AM/PM was said, so the time must be flagged');
  assert.deepEqual(p.questions, ['for']);
});

test('blueprint example: pick up medicine Thursday after work', () => {
  const p = read('Pick up medicine Thursday after work.');
  assert.equal(p.kind, 'task');
  assert.equal(p.title, 'Pick up medicine');
  assert.equal(p.date, '2026-11-12');
  assert.equal(p.time, null, 'a vague time never becomes a fake clock time');
  assert.equal(p.timeLabel, 'afterWork');
  assert.deepEqual(p.questions, ['responsible']);
});

test('blueprint example: Emma has a dentist appointment next Friday', () => {
  const p = read('Emma has a dentist appointment next Friday.');
  assert.equal(p.kind, 'appointment');
  assert.equal(p.title, 'Dentist appointment');
  assert.deepEqual(p.forIds, ['emma']);
  assert.equal(p.date, '2026-11-20');
  assert.ok(p.guessed.includes('date'), '"next Friday" is ambiguous, so it is flagged');
  assert.deepEqual(p.questions, ['time'], 'no time was given, so Daymate asks');
});

test('blueprint example: Grandpa is picking the kids up after school', () => {
  const p = read('Grandpa is picking the kids up after school.');
  assert.equal(p.kind, 'pickup');
  assert.equal(p.title, 'Pick up the kids');
  assert.equal(p.responsibleId, 'rose', 'the only grandparent answers to "Grandpa"');
  assert.deepEqual(p.forIds.sort(), ['emma', 'leo']);
  assert.equal(p.timeLabel, 'afterSchool');
  assert.equal(p.date, null);
  assert.deepEqual(p.questions, ['date'], 'no day was said, so Daymate asks');
});

test('blueprint example: remember to bring the permission slip tomorrow', () => {
  const p = read('Remember to bring the permission slip tomorrow.');
  assert.equal(p.kind, 'reminder');
  assert.equal(p.title, 'Bring the permission slip');
  assert.equal(p.date, '2026-11-09');
});

test('picking up an object is a task, picking up a person is a pickup', () => {
  assert.equal(read('Pick up the birthday cake on Saturday').kind, 'task');
  assert.equal(read('Pick up Leo on Saturday at 2pm').kind, 'pickup');
});

test('explicit dates, times, ranges and places', () => {
  const p = read("Leo's piano recital is Thursday, November 19 at 6:30pm at Lincoln Elementary");
  assert.equal(p.title, 'Piano recital');
  assert.deepEqual(p.forIds, ['leo']);
  assert.equal(p.date, '2026-11-19');
  assert.equal(p.time, '18:30');
  assert.equal(p.location, 'Lincoln Elementary');
  assert.deepEqual(p.guessed, []);
  assert.deepEqual(p.questions, []);

  const range = read('Family movie night Friday 7-9 for everyone');
  assert.equal(range.time, '19:00');
  assert.equal(range.endTime, '21:00');
  assert.equal(range.forIds.length, 5);
});

test('numeric dates follow the family locale', () => {
  assert.equal(read('Dentist for Emma on 12/3 at 3pm').date, '2026-12-03');
  assert.equal(read('Dentist for Emma on 12/3 at 3pm', { locale: 'en-GB' }).date, '2027-03-12');
});

test('a month day that has passed this year rolls to next year', () => {
  assert.equal(read('School concert March 3').date, '2027-03-03');
});

test('"I" becomes the person speaking', () => {
  const p = read('I am picking up Leo from practice at 5:15pm tomorrow');
  assert.equal(p.kind, 'pickup');
  assert.equal(p.responsibleId, 'sarah');
  assert.deepEqual(p.forIds, ['leo']);
  assert.equal(p.time, '17:15');
  assert.equal(p.location, 'practice');
});

test('never invents details that were not said', () => {
  const p = read('buy milk');
  assert.equal(p.title, 'Buy milk');
  assert.equal(p.date, null);
  assert.equal(p.time, null);
  assert.equal(p.responsibleId, null);
  assert.deepEqual(p.questions, ['date', 'responsible']);
});

test('answered or skipped questions disappear', () => {
  const p = read('buy milk');
  p.responsibleId = 'james';
  p.skip = { date: true };
  assert.deepEqual(openQuestions(p), []);
});

test('repeats: "every Tuesday", "Thursdays", "every day", "weekdays"', () => {
  const weekly = read('Soccer practice every Tuesday at 4:30');
  assert.equal(weekly.repeat, 'weekly');
  assert.equal(weekly.date, '2026-11-10');
  assert.ok(!weekly.guessed.includes('date'), 'a repeat is a fact, not a guess');
  assert.equal(read('Emma has piano on Thursdays at 5pm').repeat, 'weekly');
  assert.equal(read("Tuesday's dentist appointment at 3pm").repeat, 'none', 'a possessive is not a repeat');
  const daily = read('Take out the trash every day');
  assert.equal(daily.repeat, 'daily');
  assert.equal(daily.date, today);
  const weekdays = read('School drop-off on weekdays at 8:15am');
  assert.equal(weekdays.repeat, 'weekdays');
  assert.equal(weekdays.date, '2026-11-09', 'starts on the next weekday');
});

test('sentences from the independent review', () => {
  const ask = read('James, can you pick up Emma from soccer at 6?');
  assert.equal(ask.kind, 'pickup');
  assert.equal(ask.responsibleId, 'james');
  assert.deepEqual(ask.forIds, ['emma']);
  const pair = read('Emma and Leo have early dismissal at 1 on Friday');
  assert.deepEqual(pair.forIds.sort(), ['emma', 'leo']);
  assert.equal(pair.title, 'Early dismissal');
  const state = read('James is working late on Thursday');
  assert.deepEqual(state.forIds, ['james']);
  assert.equal(state.responsibleId, null);
  const range = read('Swim meet from 8am to noon Saturday');
  assert.equal(range.time, '08:00');
  assert.equal(range.endTime, '12:00');
  assert.equal(range.title, 'Swim meet');
  const house = read("Emma has a sleepover at Mia's house on Friday night");
  assert.equal(house.location, "Mia's house");
  assert.equal(house.title, 'Sleepover');
  assert.equal(read('Book a haircut for Emma before the 20th').kind, 'task');
  assert.equal(read('Sign Leo up for basketball by December 1st').kind, 'task');
  assert.ok(read('Grandma Rose is coming over for dinner on Sunday').guessed.includes('date'), 'today is Sunday: ambiguous');
});
