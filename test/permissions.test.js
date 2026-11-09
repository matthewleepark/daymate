import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSeeItem, canEditItem, canMarkDone, itemWriteProblem, snapshotFor } from '../server/permissions.js';

const parent = { id: 'p', access: 'everything', isManager: true };
const grandma = { id: 'g', access: 'helper', isManager: false };
const kid = { id: 'k', access: 'own', isManager: false };

const item = (fields) => ({ kind: 'event', forIds: [], responsibleId: null, createdBy: 'p', ...fields });

test('parents see everything', () => {
  assert.ok(canSeeItem(parent, item({ kind: 'appointment', forIds: ['x'] })));
});

test('helpers see the pickups they do and anything they are part of, nothing else', () => {
  assert.ok(canSeeItem(grandma, item({ kind: 'pickup', forIds: ['k'], responsibleId: 'g' })));
  assert.ok(canSeeItem(grandma, item({ kind: 'task', responsibleId: 'g' })));
  assert.equal(canSeeItem(grandma, item({ kind: 'pickup', forIds: ['k'], responsibleId: 'p' })), false, "someone else's pickup");
  assert.equal(canSeeItem(grandma, item({ kind: 'appointment', forIds: ['p'] })), false);
});

test('kids see only what involves them', () => {
  assert.ok(canSeeItem(kid, item({ forIds: ['k'] })));
  assert.equal(canSeeItem(kid, item({ kind: 'pickup', forIds: ['other'] })), false);
});

test('the person responsible can tick it off but not everyone can edit', () => {
  const pickup = item({ kind: 'pickup', forIds: ['k'], responsibleId: 'g' });
  assert.ok(canMarkDone(grandma, pickup));
  assert.ok(canEditItem(grandma, pickup));
  assert.ok(canMarkDone(kid, pickup), 'the child it is for may mark it done');
  assert.equal(canEditItem(kid, pickup), false);
});

test('children may only write items about themselves', () => {
  assert.equal(itemWriteProblem(kid, item({ kind: 'reminder', forIds: ['k'] })), null);
  assert.equal(itemWriteProblem(kid, item({ kind: 'reminder', forIds: ['k', 'p'] })), 'not_allowed');
  assert.equal(itemWriteProblem(kid, item({ kind: 'task', responsibleId: 'g' })), 'not_allowed');
  assert.equal(itemWriteProblem(kid, item({ kind: 'pickup', forIds: ['k'] })), 'not_allowed');
  assert.equal(itemWriteProblem(grandma, item({ kind: 'pickup', forIds: ['k'] })), null);
});

test('invite codes, access levels and contact details are hidden from non-managers', () => {
  const household = { id: 'h', name: 'Test', checkinTime: '07:30', timeZone: 'UTC', language: 'en' };
  const members = [
    { ...parent, name: 'P', role: 'parent', inviteCode: null, contact: null, joined: true },
    { ...grandma, name: 'G', role: 'grandparent', inviteCode: 'AAAA-BBBB', contact: 'g@example.com', joined: true, feedToken: 'tok' },
  ];
  const asGrandma = snapshotFor(grandma, household, members, []);
  assert.equal(asGrandma.members[1].inviteCode, 'AAAA-BBBB', 'you can see your own code');
  assert.equal(asGrandma.members[1].feedToken, 'tok', 'and your own calendar link');
  assert.equal(asGrandma.members[1].contact, undefined);
  assert.equal(asGrandma.members[0].access, undefined, "others' access levels are not shown");
  const asParent = snapshotFor(parent, household, members, []);
  assert.equal(asParent.members[1].contact, 'g@example.com');
  assert.equal(asParent.members[1].feedToken, undefined, 'calendar links are private even from managers');
});
