import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSeeItem, canEditItem, canMarkDone, snapshotFor } from '../server/permissions.js';

const parent = { id: 'p', access: 'everything', isManager: true };
const grandma = { id: 'g', access: 'helper', isManager: false };
const kid = { id: 'k', access: 'own', isManager: false };

const item = (fields) => ({ kind: 'event', forIds: [], responsibleId: null, createdBy: 'p', ...fields });

test('parents see everything', () => {
  assert.ok(canSeeItem(parent, item({ kind: 'appointment', forIds: ['x'] })));
});

test('helpers see pickups and their own things, nothing else', () => {
  assert.ok(canSeeItem(grandma, item({ kind: 'pickup', forIds: ['k'] })));
  assert.ok(canSeeItem(grandma, item({ kind: 'task', responsibleId: 'g' })));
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

test('invite codes and contact details are hidden from non-managers', () => {
  const household = { id: 'h', name: 'Test', checkinTime: '07:30' };
  const members = [
    { ...parent, name: 'P', inviteCode: null, contact: null, joined: true },
    { ...grandma, name: 'G', inviteCode: 'AAAA-BBBB', contact: 'g@example.com', joined: true },
  ];
  const asGrandma = snapshotFor(grandma, household, members, []);
  assert.equal(asGrandma.members[1].inviteCode, 'AAAA-BBBB', 'you can see your own code');
  assert.equal(asGrandma.members[1].contact, undefined);
  const asParent = snapshotFor(parent, household, members, []);
  assert.equal(asParent.members[1].contact, 'g@example.com');
});
