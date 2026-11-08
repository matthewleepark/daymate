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

before(async () => {
  const repo = openDatabase(':memory:');
  const assistant = createAssistant({}); // AI off: tests never call the network
  const app = createApp({ repo, assistant, webRoot: resolve('web'), log: { error() {} } });
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

/** A tiny client that remembers its session cookie, like a browser. */
function client() {
  let cookie = '';
  return async function call(method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const data = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
    return { status: res.status, data };
  };
}

async function newFamily() {
  const parent = client();
  const { status, data } = await parent('POST', '/api/households', {
    householdName: 'The Testers',
    me: { name: 'Pat', role: 'parent' },
    members: [
      { name: 'Kai', role: 'child' },
      { name: 'Grandma June', role: 'grandparent', invite: true },
    ],
  });
  assert.equal(status, 201);
  const byName = Object.fromEntries(data.snapshot.members.map((m) => [m.name, m]));
  return { parent, snapshot: data.snapshot, byName };
}

test('health check reports the AI reader is off', async () => {
  const { status, data } = await client()('GET', '/api/health');
  assert.equal(status, 200);
  assert.deepEqual(data, { ok: true, ai: false });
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

test('creating a family signs you in as its manager', async () => {
  const { snapshot, byName } = await newFamily();
  assert.equal(snapshot.household.name, 'The Testers');
  assert.equal(snapshot.members.length, 3);
  assert.equal(byName.Pat.isManager, true);
  assert.equal(byName.Kai.access, 'own');
  assert.equal(byName['Grandma June'].access, 'helper');
  assert.match(byName['Grandma June'].inviteCode, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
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

test('bad items are rejected', async () => {
  const { parent } = await newFamily();
  const noTitle = await parent('POST', '/api/items', { kind: 'event', title: '  ', date: '2026-11-20' });
  assert.equal(noTitle.status, 400);
  const noDate = await parent('POST', '/api/items', { kind: 'appointment', title: 'Dentist' });
  assert.equal(noDate.status, 400);
});

test('an invited grandparent joins with a code and only sees what they should', async () => {
  const { parent, byName } = await newFamily();
  const june = byName['Grandma June'];
  await parent('POST', '/api/items', { kind: 'pickup', title: 'School pickup', date: '2026-11-20', time: '15:15', forIds: [byName.Kai.id], responsibleId: june.id });
  await parent('POST', '/api/items', { kind: 'appointment', title: 'Private appointment', date: '2026-11-20', forIds: [byName.Pat.id] });

  const grandma = client();
  const joined = await grandma('POST', '/api/join', { code: june.inviteCode.toLowerCase().replace('-', ' ') });
  assert.equal(joined.status, 200);
  const titles = joined.data.snapshot.items.map((i) => i.title);
  assert.deepEqual(titles, ['School pickup']);
  assert.equal(joined.data.snapshot.meId, june.id);

  // Helpers cannot manage the family.
  const tryAdd = await grandma('POST', '/api/members', { name: 'Stranger' });
  assert.equal(tryAdd.status, 403);
});

test('a wrong code is refused', async () => {
  const { status } = await client()('POST', '/api/join', { code: 'ZZZZ-ZZZZ' });
  assert.equal(status, 404);
});

test('families cannot see each other', async () => {
  const a = await newFamily();
  const b = await newFamily();
  const add = await a.parent('POST', '/api/items', { kind: 'task', title: 'Secret task' });
  const peek = await b.parent('PATCH', `/api/items/${add.data.itemId}`, { done: true });
  assert.equal(peek.status, 404);
});

test('requests from another website are blocked', async () => {
  const res = await fetch(`${base}/api/households`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ me: { name: 'X' } }),
  });
  assert.equal(res.status, 403);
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

test('managers can export and delete everything', async () => {
  const { parent } = await newFamily();
  const exp = await parent('GET', '/api/export');
  assert.equal(exp.status, 200);
  assert.equal(exp.data.members.length, 3);
  const del = await parent('DELETE', '/api/household');
  assert.equal(del.status, 200);
  const after = await parent('GET', '/api/me');
  assert.equal(after.status, 401);
});

test('the sample family loads with a full day', async () => {
  const sample = client();
  const { status, data } = await sample('POST', '/api/households/sample', { today: '2026-11-08' });
  assert.equal(status, 201);
  assert.equal(data.snapshot.members.length, 5);
  assert.ok(data.snapshot.items.filter((i) => i.date === '2026-11-08').length >= 5);
});
