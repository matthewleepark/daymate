// The Korean sentence reader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { understandText } from '../web/js/core/understand.js';

const members = [
  { id: 'sarah', name: '수진', role: 'parent' },
  { id: 'james', name: '민호', role: 'parent' },
  { id: 'emma', name: '지민', role: 'child' },
  { id: 'leo', name: '서준', role: 'child' },
  { id: 'rose', name: '할머니', role: 'grandparent' },
];
// 2026-11-28 is a Saturday.
const read = (text) => understandText(text, { today: '2026-11-28', members, meId: 'sarah', locale: 'ko-KR' });

test('Korean: appointment next Friday afternoon for a child (name with particle)', () => {
  const p = read('다음 주 금요일 오후 3시에 지민이 치과 예약');
  assert.equal(p.kind, 'appointment');
  assert.equal(p.date, '2026-12-04');
  assert.equal(p.time, '15:00');
  assert.deepEqual(p.forIds, ['emma']);
  assert.equal(p.title, '치과 예약');
  assert.deepEqual(p.guessed, []);
});

test('Korean: grandma picks up the kids after school', () => {
  const p = read('할머니가 방과 후에 아이들 데리러 가요');
  assert.equal(p.kind, 'pickup');
  assert.equal(p.responsibleId, 'rose');
  assert.deepEqual(p.forIds.sort(), ['emma', 'leo']);
  assert.equal(p.timeLabel, 'afterSchool');
  assert.equal(p.date, null, 'no day was said, so Daymate asks');
  assert.ok(p.questions.includes('date'));
});

test('Korean: times without 오전/오후 are guessed and flagged; 반 means half past', () => {
  const p = read('축구 연습은 화요일 4시 반');
  assert.equal(p.kind, 'event');
  assert.equal(p.date, '2026-12-01');
  assert.equal(p.time, '16:30');
  assert.ok(p.guessed.includes('time'));
  assert.equal(p.title, '축구 연습');
});

test('Korean: repeats, ranges, places', () => {
  const weekly = read('매주 목요일 오후 5시 피아노 레슨');
  assert.equal(weekly.repeat, 'weekly');
  assert.equal(weekly.date, '2026-12-03');
  assert.equal(weekly.time, '17:00');
  assert.equal(weekly.title, '피아노 레슨');
  const range = read('토요일 오전 9시부터 11시까지 수영장에서 수영 대회');
  assert.equal(range.time, '09:00');
  assert.equal(range.endTime, '11:00');
  assert.equal(range.location, '수영장');
  assert.equal(range.title, '수영 대회');
  assert.ok(range.guessed.includes('date'), 'Saturday said on a Saturday is checked');
});

test('Korean: dates, tasks and reminders, and "I"', () => {
  const task = read('목요일 퇴근 후에 약 찾아오기');
  assert.equal(task.kind, 'task');
  assert.equal(task.timeLabel, 'afterWork');
  assert.equal(task.title, '약 찾아오기');
  const rem = read('내일 준비물 챙기기');
  assert.equal(rem.kind, 'reminder');
  assert.equal(rem.date, '2026-11-29');
  const mine = read('제가 12월 5일에 장보기 할게요');
  assert.equal(mine.responsibleId, 'sarah');
  assert.equal(mine.date, '2026-12-05');
  assert.equal(mine.title, '장보기');
});
