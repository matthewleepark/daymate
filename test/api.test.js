// End-to-end API tests: a real server on a random port, an in-memory database,
// and fetch() acting as the app.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { resolve } from 'node:path';

import { openDatabase } from '../server/db.js';
import { createAssistant } from '../server/assistant.js';
import { createApp } from '../server/app.js';

let server;
let base;
let repo;
const sent = []; // what the fake push service received

before(async () => {
  repo = openDatabase(':memory:');
  const assistant = createAssistant({}); // AI off: tests never call the network
  const pusher = {
    enabled: true,
    publicKey: 'TEST_PUBLIC_KEY',
    async sendToMember(memberId, payload) {
      sent.push({ memberId, payload });
      return 1;
    },
  };
  const app = createApp({ repo, assistant, pusher, webRoot: resolve('web'), log: { error() {} } });
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

/** A tiny client that remembers its session cookie and sends the CSRF header, like the real app. */
function client() {
  let cookie = '';
  const call = async (method, path, body, extraHeaders = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        'X-Daymate': '1',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...extraHeaders,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : await res.text();
    return { status: res.status, data, headers: res.headers };
  };
  call.cookie = () => cookie;
  return call;
}

async function newFamily(extraMembers = []) {
  const parent = client();
  const { status, data } = await parent('POST', '/api/households', {
    householdName: 'The Testers',
    timeZone: 'America/Los_Angeles',
    me: { name: 'Pat', role: 'parent' },
    members: [
      { name: 'Kai', role: 'child' },
      { name: 'Grandma June', role: 'grandparent', invite: true },
      ...extraMembers,
    ],
  });
  assert.equal(status, 201);
  const byName = Object.fromEntries(data.snapshot.members.map((m) => [m.name, m]));
  return { parent, snapshot: data.snapshot, byName };
}

async function joinAs(code) {
  const c = client();
  const res = await c('POST', '/api/join', { code });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return c;
}

test('health check reports what is switched on', async () => {
  const { status, data } = await client()('GET', '/api/health');
  assert.equal(status, 200);
  assert.deepEqual(data, { ok: true, ai: false, push: true });
});

test('the app files are served, but nothing outside web/', async () => {
  const ok = await fetch(`${base}/`);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-security-policy'), /default-src 'self'/);
  const sneaky = await fetch(`${base}/..%2fpackage.json`);
  assert.equal(sneaky.status, 404);
});

test('you must be signed in to read family data', async () => {
  const { status } = await client()('GET', '/api/me');
  assert.equal(status, 401);
});

test('creating a family signs you in as its manager, with the household time zone', async () => {
  const { snapshot, byName } = await newFamily();
  assert.equal(snapshot.household.name, 'The Testers');
  assert.equal(snapshot.household.timeZone, 'America/Los_Angeles');
  assert.equal(snapshot.members.length, 3);
  assert.equal(byName.Pat.isManager, true);
  assert.equal(byName.Kai.access, 'own');
  assert.equal(byName['Grandma June'].access, 'helper');
  assert.match(byName['Grandma June'].inviteCode, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.ok(byName['Grandma June'].inviteExpiresAt > new Date().toISOString(), 'invites expire');
});

test('items: add, mark done, edit, delete', async () => {
  const { parent, byName } = await newFamily();
  const add = await parent('POST', '/api/items', {
    kind: 'appointment', title: 'Dentist', date: '2026-11-20', time: '15:00', forIds: [byName.Kai.id], source: 'text',
  });
  assert.equal(add.status, 201);
  const id = add.data.itemId;

  const done = await parent('PATCH', `/api/items/${id}`, { done: true });
  const saved = done.data.snapshot.items.find((i) => i.id === id);
  assert.equal(saved.done, true);
  assert.equal(saved.doneBy, byName.Pat.id);

  const edit = await parent('PATCH', `/api/items/${id}`, { time: '16:00' });
  assert.equal(edit.data.snapshot.items.find((i) => i.id === id).time, '16:00');

  const del = await parent('DELETE', `/api/items/${id}`);
  assert.equal(del.data.snapshot.items.some((i) => i.id === id), false);
});

test('repeating items: one day can be ticked or removed without touching the series', async () => {
  const { parent, byName } = await newFamily();
  const add = await parent('POST', '/api/items', {
    kind: 'task', title: 'Take out the bins', date: '2026-11-10', repeat: 'weekly', responsibleId: byName.Pat.id,
  });
  const id = add.data.itemId;
  const tick = await parent('PATCH', `/api/items/${id}`, { done: true, date: '2026-11-17' });
  const item = tick.data.snapshot.items.find((i) => i.id === id);
  assert.deepEqual(item.doneDates, ['2026-11-17']);
  assert.equal(item.done, false, 'the series itself is not done');

  const skip = await parent('DELETE', `/api/items/${id}?date=2026-11-24`);
  const after = skip.data.snapshot.items.find((i) => i.id === id);
  assert.deepEqual(after.skipDates, ['2026-11-24']);
  assert.equal(after.repeat, 'weekly');
});

test('bad items are rejected', async () => {
  const { parent } = await newFamily();
  const noTitle = await parent('POST', '/api/items', { kind: 'event', title: '  ', date: '2026-11-20' });
  assert.equal(noTitle.status, 400);
  const noDate = await parent('POST', '/api/items', { kind: 'appointment', title: 'Dentist' });
  assert.equal(noDate.status, 400);
});

test('an invited grandparent joins once with a code and only sees what involves them', async () => {
  const { parent, byName } = await newFamily();
  const june = byName['Grandma June'];
  await parent('POST', '/api/items', { kind: 'pickup', title: 'School pickup', date: '2026-11-20', time: '15:15', forIds: [byName.Kai.id], responsibleId: june.id });
  await parent('POST', '/api/items', { kind: 'pickup', title: "Dad's pickup", date: '2026-11-21', time: '15:15', forIds: [byName.Kai.id], responsibleId: byName.Pat.id });
  await parent('POST', '/api/items', { kind: 'appointment', title: 'Private appointment', date: '2026-11-20', forIds: [byName.Pat.id] });

  const grandma = client();
  const joined = await grandma('POST', '/api/join', { code: june.inviteCode.toLowerCase().replace('-', ' ') });
  assert.equal(joined.status, 200);
  assert.deepEqual(joined.data.snapshot.items.map((i) => i.title), ['School pickup']);
  assert.equal(joined.data.snapshot.meId, june.id);
  // Non-managers do not see other people's access levels or codes.
  const pat = joined.data.snapshot.members.find((m) => m.id === byName.Pat.id);
  assert.equal(pat.access, undefined);
  assert.equal(pat.inviteCode, undefined);

  // The code is spent: a second join with it fails.
  const again = await client()('POST', '/api/join', { code: june.inviteCode });
  assert.equal(again.status, 404);

  // Helpers cannot manage the family.
  const tryAdd = await grandma('POST', '/api/members', { name: 'Stranger' });
  assert.equal(tryAdd.status, 403);
});

test('an expired invite code is refused and cleared', async () => {
  const { byName } = await newFamily();
  const june = byName['Grandma June'];
  repo.setInviteCode(june.id, june.inviteCode, new Date(Date.now() - 1000).toISOString());
  const { status, data } = await client()('POST', '/api/join', { code: june.inviteCode });
  assert.equal(status, 410);
  assert.equal(data.error, 'code_expired');
  assert.equal(repo.getMember(june.id).inviteCode, null);
});

test('a wrong code is refused', async () => {
  const { status } = await client()('POST', '/api/join', { code: 'ZZZZ-ZZZZ' });
  assert.equal(status, 404);
});

test('a code locks after ten wrong tries even from different addresses', async () => {
  const { parent, byName } = await newFamily([{ name: 'Sam', role: 'parent', invite: true }]);
  const sam = byName.Sam;
  // Ten guesses at Sam's code (all wrong because of a typo) lock that code.
  for (let i = 0; i < 10; i++) {
    const wrong = sam.inviteCode.slice(0, -1) + (sam.inviteCode.endsWith('A') ? 'B' : 'A');
    const res = await client()('POST', '/api/join', { code: wrong });
    assert.ok([404, 429].includes(res.status));
  }
  // Same code value, same lock. (We lock the guessed string, so the typo'd code is now blocked.)
  const typo = sam.inviteCode.slice(0, -1) + (sam.inviteCode.endsWith('A') ? 'B' : 'A');
  const blocked = await client()('POST', '/api/join', { code: typo });
  assert.equal(blocked.status, 429);
  // The real code still works for Sam.
  const ok = await client()('POST', '/api/join', { code: sam.inviteCode });
  assert.equal(ok.status, 200);
  void parent;
});

test('demoting a parent removes their manager power; the last manager cannot be demoted', async () => {
  const { parent, byName } = await newFamily([{ name: 'Sam', role: 'parent', invite: true }]);
  const sam = byName.Sam;
  assert.equal(sam.isManager, true);
  const demote = await parent('PATCH', `/api/members/${sam.id}`, { access: 'own', role: 'child' });
  assert.equal(demote.data.snapshot.members.find((m) => m.id === sam.id).isManager, false);

  // Promote Grandma June and she becomes a manager only if she is a parent.
  const june = byName['Grandma June'];
  const promote = await parent('PATCH', `/api/members/${june.id}`, { access: 'everything' });
  assert.equal(promote.data.snapshot.members.find((m) => m.id === june.id).isManager, false);
  const asParent = await parent('PATCH', `/api/members/${june.id}`, { access: 'everything', role: 'parent' });
  assert.equal(asParent.data.snapshot.members.find((m) => m.id === june.id).isManager, true);

  // Nobody can change their own access.
  const self = await parent('PATCH', `/api/members/${byName.Pat.id}`, { access: 'own' });
  assert.equal(self.data.snapshot.members.find((m) => m.id === byName.Pat.id).access, 'everything');

  // Removing the only other manager is fine; removing the last one is not.
  const removeJune = await parent('DELETE', `/api/members/${june.id}`);
  assert.equal(removeJune.status, 200);
  const sam2 = await parent('PATCH', `/api/members/${sam.id}`, { access: 'everything', role: 'parent' });
  assert.equal(sam2.data.snapshot.members.find((m) => m.id === sam.id).isManager, true);
  await parent('PATCH', `/api/members/${sam.id}`, { access: 'own' }); // Pat remains the manager
  const lastDemote = await parent('PATCH', `/api/members/${byName.Pat.id}`, { access: 'own' });
  assert.equal(lastDemote.data.snapshot.members.find((m) => m.id === byName.Pat.id).isManager, true);
});

test('children can only plan for themselves', async () => {
  const { parent, byName } = await newFamily();
  const kai = byName.Kai;
  await parent('POST', `/api/members/${kai.id}/invite`, {});
  const code = (await parent('GET', '/api/me')).data.snapshot.members.find((m) => m.id === kai.id).inviteCode;
  const kid = await joinAs(code);

  const forParent = await kid('POST', '/api/items', { kind: 'task', title: 'Buy me a pony', forIds: [byName.Pat.id] });
  assert.equal(forParent.status, 403);
  const pickup = await kid('POST', '/api/items', { kind: 'pickup', title: 'Stranger picks me up', date: '2026-11-20', forIds: [kai.id] });
  assert.equal(pickup.status, 403);
  const own = await kid('POST', '/api/items', { kind: 'reminder', title: 'Pack my library book', date: '2026-11-20', forIds: [kai.id] });
  assert.equal(own.status, 201);
});

test('removing a person cleans them out of every item', async () => {
  const { parent, byName } = await newFamily();
  const june = byName['Grandma June'];
  const add = await parent('POST', '/api/items', { kind: 'pickup', title: 'Pickup', date: '2026-11-20', time: '15:00', forIds: [byName.Kai.id, june.id], responsibleId: june.id });
  const res = await parent('DELETE', `/api/members/${june.id}`);
  const item = res.data.snapshot.items.find((i) => i.id === add.data.itemId);
  assert.deepEqual(item.forIds, [byName.Kai.id]);
  assert.equal(item.responsibleId, null);
});

test('families cannot see each other', async () => {
  const a = await newFamily();
  const b = await newFamily();
  const add = await a.parent('POST', '/api/items', { kind: 'task', title: 'Secret task' });
  const peek = await b.parent('PATCH', `/api/items/${add.data.itemId}`, { done: true });
  assert.equal(peek.status, 404);
});

test('requests without the app header, or from another website, are blocked', async () => {
  const noHeader = await fetch(`${base}/api/households`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ me: { name: 'X' } }),
  });
  assert.equal(noHeader.status, 403);
  const evil = await fetch(`${base}/api/households`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Daymate': '1', Origin: 'https://evil.example' },
    body: JSON.stringify({ me: { name: 'X' } }),
  });
  assert.equal(evil.status, 403);
});

test('strangers are turned away before their request body is read', async () => {
  const big = 'x'.repeat(200_000);
  const { status, data } = await client()('POST', '/api/understand/photo', { image: big });
  assert.equal(status, 401);
  assert.equal(data.error, 'signed_out');
});

test('understanding a sentence works without the AI (rules engine)', async () => {
  const { parent, byName } = await newFamily();
  const { status, data } = await parent('POST', '/api/understand', { text: 'Kai has a dentist appointment on 11/20 at 3pm', today: '2026-11-08' });
  assert.equal(status, 200);
  assert.equal(data.engine, 'rules');
  const [p] = data.proposals;
  assert.equal(p.kind, 'appointment');
  assert.deepEqual(p.forIds, [byName.Kai.id]);
  assert.equal(p.time, '15:00');
});

test('photo reading says clearly when the AI reader is off', async () => {
  const { parent } = await newFamily();
  const { status, data } = await parent('POST', '/api/understand/photo', { image: 'data:image/png;base64,iVBORw0KGgo=' });
  assert.equal(status, 503);
  assert.equal(data.error, 'ai_off');
});

test('push: devices subscribe, get a test message, and unsubscribe', async () => {
  const { parent, byName } = await newFamily();
  const key = await parent('GET', '/api/push/key');
  assert.deepEqual(key.data, { enabled: true, publicKey: 'TEST_PUBLIC_KEY' });
  const bad = await parent('POST', '/api/push/subscribe', { subscription: { endpoint: 'http://not-https' } });
  assert.equal(bad.status, 400);
  const sub = { endpoint: 'https://push.example/abc', keys: { p256dh: 'P', auth: 'A' } };
  const ok = await parent('POST', '/api/push/subscribe', { subscription: sub });
  assert.equal(ok.status, 200);
  assert.equal(repo.hasPushSubscription(byName.Pat.id), true);
  sent.length = 0;
  const testMsg = await parent('POST', '/api/push/test', {});
  assert.equal(testMsg.data.delivered, 1);
  assert.equal(sent[0].memberId, byName.Pat.id);
  await parent('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint });
  assert.equal(repo.hasPushSubscription(byName.Pat.id), false);
});

test('calendar feed: a private link shows only what that person may see', async () => {
  const { parent, byName } = await newFamily();
  const june = byName['Grandma June'];
  await parent('POST', '/api/items', { kind: 'pickup', title: 'School pickup', date: '2026-11-20', time: '15:15', forIds: [byName.Kai.id], responsibleId: june.id, repeat: 'weekly' });
  await parent('POST', '/api/items', { kind: 'appointment', title: 'Secret; appointment, with commas', date: '2026-11-21', time: '09:00', forIds: [byName.Pat.id] });

  const grandma = await joinAs(june.inviteCode);
  const { data } = await grandma('POST', '/api/me/feed', {});
  assert.match(data.token, /^[A-Za-z0-9_-]{32}$/);
  const feed = await fetch(`${base}/api/feed/${data.token}.ics`);
  assert.equal(feed.status, 200);
  assert.match(feed.headers.get('content-type'), /text\/calendar/);
  const text = await feed.text();
  assert.match(text, /BEGIN:VCALENDAR/);
  assert.match(text, /SUMMARY:Pickup: School pickup/);
  assert.match(text, /RRULE:FREQ=WEEKLY/);
  assert.match(text, /DTSTART;TZID=America\/Los_Angeles:20261120T151500/);
  assert.doesNotMatch(text, /Secret/);

  // The parent's feed has the appointment, with commas and semicolons escaped.
  const mine = await parent('POST', '/api/me/feed', {});
  const pText = await (await fetch(`${base}/api/feed/${mine.data.token}.ics`)).text();
  assert.match(pText, /SUMMARY:Appointment: Secret\\; appointment\\, with commas/);

  const wrong = await fetch(`${base}/api/feed/nope.ics`);
  assert.equal(wrong.status, 404);
});

test('managers can export (without codes) and delete everything', async () => {
  const { parent } = await newFamily();
  const exp = await parent('GET', '/api/export');
  assert.equal(exp.status, 200);
  assert.equal(exp.data.members.length, 3);
  assert.ok(exp.data.members.every((m) => m.inviteCode === undefined), 'export must not contain credentials');
  const del = await parent('DELETE', '/api/household');
  assert.equal(del.status, 200);
  const after = await parent('GET', '/api/me');
  assert.equal(after.status, 401);
});

test('sign out everywhere ends every session for that person', async () => {
  const { parent, byName } = await newFamily();
  await parent('POST', `/api/members/${byName.Pat.id}/invite`, {});
  const code = (await parent('GET', '/api/me')).data.snapshot.members.find((m) => m.id === byName.Pat.id).inviteCode;
  const second = await joinAs(code);
  await second('POST', '/api/logout/all', {});
  assert.equal((await parent('GET', '/api/me')).status, 401);
});

test('the sample family loads with a full day', async () => {
  const sample = client();
  const { status, data } = await sample('POST', '/api/households/sample', { today: '2026-11-08' });
  assert.equal(status, 201);
  assert.equal(data.snapshot.members.length, 5);
  assert.ok(data.snapshot.items.filter((i) => i.date === '2026-11-08').length >= 5);
});
