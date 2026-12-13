// Connected calendars and inboxes: reading .ics, safety checks, encryption, and the API end to end.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

import { parseIcs, eventsToProposals, toFamilyTime } from '../web/js/core/ics-import.js';
import { isPrivateAddress, normalizeCalendarUrl, safeFetchText } from '../server/safe-fetch.js';
import { createVault } from '../server/secrets.js';
import { openDatabase } from '../server/db.js';
import { createAssistant } from '../server/assistant.js';
import { createApp } from '../server/app.js';
import { createConnections } from '../server/connections.js';

const members = [
  { id: 'pat', name: 'Pat', role: 'parent' },
  { id: 'kai', name: 'Kai', role: 'child' },
];

function ics(events, name = 'School') {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', `X-WR-CALNAME:${name}`, ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
}

// ---------- the .ics reader ----------

test('ics: UTC, zoned and all-day times land in the family time zone', () => {
  const text = ics([
    ['UID:a', 'SUMMARY:Kai dentist', 'DTSTART:20261204T230000Z', 'DTEND:20261205T000000Z', 'LOCATION:Bright Smile\\, Suite 2'],
    ['UID:b', 'SUMMARY:Field trip', 'DTSTART;VALUE=DATE:20261210', 'DTEND;VALUE=DATE:20261211'],
    ['UID:c', 'SUMMARY:Concert', 'DTSTART;TZID=America/New_York:20261212T180000', 'DTEND;TZID=America/New_York:20261212T190000'],
  ]);
  const { events, calendarName } = parseIcs(text);
  assert.equal(calendarName, 'School');
  assert.equal(events.length, 3);
  const found = eventsToProposals(events, { today: '2026-11-28', timeZone: 'America/Los_Angeles', members, ownerId: 'pat' });
  const byTitle = Object.fromEntries(found.map((f) => [f.proposal.title, f.proposal]));
  assert.deepEqual([byTitle['Kai dentist'].date, byTitle['Kai dentist'].time, byTitle['Kai dentist'].endTime], ['2026-12-04', '15:00', '16:00']);
  assert.equal(byTitle['Kai dentist'].kind, 'appointment', 'the sentence reader spots the kind');
  assert.deepEqual(byTitle['Kai dentist'].forIds, ['kai'], 'and the person');
  assert.equal(byTitle['Kai dentist'].location, 'Bright Smile, Suite 2');
  assert.deepEqual([byTitle['Field trip'].date, byTitle['Field trip'].time], ['2026-12-10', null]);
  assert.deepEqual(byTitle['Field trip'].forIds, ['pat'], 'nobody named: it belongs to whoever connected the calendar');
  assert.deepEqual([byTitle.Concert.date, byTitle.Concert.time], ['2026-12-12', '15:00'], 'New York 6 PM is 3 PM in Los Angeles');
});

test('ics: repeats map to Daymate repeats; cancelled, past, our own feed and odd rules are skipped', () => {
  const text = ics([
    ['UID:w', 'SUMMARY:Swim', 'DTSTART:20261105T010000Z', 'RRULE:FREQ=WEEKLY;UNTIL=20270301T000000Z', 'EXDATE:20261210T010000Z'],
    ['UID:d', 'SUMMARY:Bus', 'DTSTART;TZID=America/Los_Angeles:20261130T073000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'],
    ['UID:x', 'SUMMARY:Cancelled thing', 'DTSTART:20261201T170000Z', 'STATUS:CANCELLED'],
    ['UID:p', 'SUMMARY:Last month', 'DTSTART:20261001T170000Z'],
    ['UID:i1@daymate', 'SUMMARY:Pickup: School pickup', 'DTSTART:20261201T230000Z'],
    ['UID:o', 'SUMMARY:Every other week', 'DTSTART:20261201T170000Z', 'RRULE:FREQ=WEEKLY;INTERVAL=2'],
    ['UID:v', 'SUMMARY:Alarm inside', 'DTSTART:20261202T170000Z', 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'SUMMARY:Not the title', 'END:VALARM'],
  ]);
  const found = eventsToProposals(parseIcs(text).events, { today: '2026-11-28', timeZone: 'America/Los_Angeles', members, ownerId: 'pat' });
  const titles = found.map((f) => f.proposal.title);
  assert.ok(!titles.includes('Cancelled thing'));
  assert.ok(!titles.includes('Last month'));
  assert.ok(!titles.some((x) => x.startsWith('Pickup:')), 'Daymate’s own feed is never imported back');
  const swim = found.find((f) => f.proposal.title === 'Swim').proposal;
  assert.deepEqual([swim.repeat, swim.date, swim.time, swim.repeatUntil], ['weekly', '2026-11-04', '17:00', '2027-03-01']);
  assert.deepEqual(swim.skipDates, ['2026-12-09']);
  assert.equal(found.find((f) => f.proposal.title === 'Bus').proposal.repeat, 'weekdays');
  assert.equal(found.find((f) => f.proposal.title === 'Every other week').proposal.repeat, 'none', 'a rule Daymate cannot repeat is suggested once');
  assert.ok(titles.includes('Alarm inside'), 'an alarm inside an event does not replace its title');
});

test('ics: folded lines and junk do not break the reader', () => {
  const text = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:f\r\nSUMMARY:A very long summary that\r\n  continues here\r\nDTSTART:20261203T170000Z\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:no start\r\nEND:VEVENT\r\nnonsense line\r\nEND:VCALENDAR';
  const { events } = parseIcs(text);
  assert.equal(events.length, 1);
  assert.equal(events[0].summary, 'A very long summary that continues here');
  assert.deepEqual(toFamilyTime({ date: '2026-03-08', time: '10:30', utc: true }, 'America/Los_Angeles'), { date: '2026-03-08', time: '03:30' }, 'daylight saving starts that morning');
});

// ---------- safety and secrets ----------

test('calendar links: only public http(s) addresses, webcal becomes https', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '17.253.144.10', '2607:f8b0:4005::200e']) assert.equal(isPrivateAddress(ip), false, ip);
  assert.equal(normalizeCalendarUrl('webcal://p123-caldav.icloud.com/published/2/abc').href, 'https://p123-caldav.icloud.com/published/2/abc');
  assert.throws(() => normalizeCalendarUrl('file:///etc/passwd'), { code: 'bad_url' });
  assert.throws(() => normalizeCalendarUrl('https://user:pw@example.com/cal.ics'), { code: 'bad_url' });
  await assert.rejects(safeFetchText('http://127.0.0.1:1/cal.ics'), { code: 'blocked_address' });
  await assert.rejects(safeFetchText('http://localhost:1/cal.ics'), { code: 'blocked_address' }, 'names that resolve to private addresses are blocked too');
});

test('secrets are encrypted and tamper-proof', () => {
  const vault = createVault(randomBytes(32));
  const sealed = vault.seal('https://calendar.google.com/calendar/ical/secret/basic.ics');
  assert.ok(!sealed.includes('google'));
  assert.equal(vault.open(sealed), 'https://calendar.google.com/calendar/ical/secret/basic.ics');
  assert.equal(createVault(randomBytes(32)).open(sealed), null, 'another key cannot read it');
  assert.equal(vault.open(sealed.slice(0, -4) + 'AAAA'), null, 'a changed value is refused');
});

// ---------- the API, with a fake calendar and a fake Google ----------

let server;
let base;
let repo;
const calendars = new Map(); // url -> ics text
const pushes = [];
const googleCalls = [];

function in10Days(hour = 17) {
  const d = new Date(Date.now() + 10 * 86400_000);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
}

before(async () => {
  repo = openDatabase(':memory:');
  const pusher = { enabled: true, publicKey: 'k', async sendToMember(memberId, payload) { pushes.push({ memberId, payload }); return 1; } };
  const connections = createConnections({
    repo,
    vault: createVault(randomBytes(32)),
    assistant: createAssistant({}),
    pusher,
    google: { clientId: 'test-client', clientSecret: 'test-secret' },
    log: { warn() {}, error() {} },
    async fetchText(url) {
      if (!calendars.has(url)) { const e = new Error('nope'); e.code = 'calendar_unreachable'; throw Object.assign(e, { name: 'FetchError' }); }
      return calendars.get(url);
    },
    async fetchJson(url, options) {
      googleCalls.push(url);
      if (url.includes('oauth2.googleapis.com/token')) {
        const body = new URLSearchParams(options.body);
        if (body.get('grant_type') === 'authorization_code') {
          assert.equal(body.get('code'), 'good-code');
          const idToken = `x.${Buffer.from(JSON.stringify({ email: 'pat@example.com' })).toString('base64url')}.y`;
          return { access_token: 'at', refresh_token: 'rt-secret', id_token: idToken };
        }
        assert.equal(body.get('refresh_token'), 'rt-secret');
        return { access_token: 'at2' };
      }
      if (url.includes('/calendar/v3/')) {
        const start = new Date(Date.now() + 3 * 86400_000);
        start.setUTCHours(18, 0, 0, 0);
        return { items: [{ id: 'g1', summary: 'Kai piano recital', location: 'Hall', start: { dateTime: start.toISOString() }, end: { dateTime: new Date(start.getTime() + 3600_000).toISOString() } }] };
      }
      throw new Error(`unexpected ${url}`);
    },
  });
  const app = createApp({ repo, assistant: createAssistant({}), pusher, webRoot: resolve('web'), connections, log: { error() {} } });
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

function client() {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method, redirect: 'manual',
      headers: { 'X-Daymate': '1', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, data: type.includes('json') ? await res.json() : null, headers: res.headers };
  };
}

async function family() {
  const parent = client();
  const { data } = await parent('POST', '/api/households', {
    householdName: 'Testers', timeZone: 'UTC', me: { name: 'Pat', role: 'parent' }, members: [{ name: 'Kai', role: 'child' }, { name: 'Grandma June', role: 'grandparent', invite: true }],
  });
  return { parent, snapshot: data.snapshot, byName: Object.fromEntries(data.snapshot.members.map((m) => [m.name, m])) };
}

test('calendar link: connect, suggestions arrive, add one, dismiss one, nothing is suggested twice', async () => {
  const { parent } = await family();
  const url = 'https://school.example/calendar.ics';
  calendars.set(url, ics([
    ['UID:s1', 'SUMMARY:Kai field trip', `DTSTART:${in10Days(17)}`],
    ['UID:s2', 'SUMMARY:Bake sale', `DTSTART:${in10Days(20)}`],
  ], 'Lincoln Elementary'));

  assert.equal((await parent('POST', '/api/connections/ics', { url: 'https://nowhere.example/x.ics' })).status, 502, 'a link that does not work is not saved');
  const res = await parent('POST', '/api/connections/ics', { url, provider: 'school' });
  assert.equal(res.status, 201);
  assert.equal(res.data.added, 2);
  const snap = res.data.snapshot;
  assert.equal(snap.connections.length, 1);
  assert.equal(snap.connections[0].label, 'Lincoln Elementary', 'the calendar’s own name is used');
  assert.equal(snap.connections[0].secret, undefined, 'the link is never sent back to the app');
  assert.equal(JSON.stringify(snap).includes('school.example'), false);
  assert.equal(snap.suggestions.length, 2);
  assert.equal(snap.items.length, 0, 'nothing is added on its own');

  const trip = snap.suggestions.find((s) => s.proposal.title === 'Kai field trip');
  const added = await parent('POST', `/api/suggestions/${trip.id}/accept`, {});
  assert.equal(added.status, 200);
  const item = added.data.snapshot.items.find((i) => i.id === added.data.itemId);
  assert.equal(item.title, 'Kai field trip');
  assert.equal(item.source, 'calendar');
  const sale = added.data.snapshot.suggestions.find((s) => s.proposal.title === 'Bake sale');
  const dismissed = await parent('POST', `/api/suggestions/${sale.id}/dismiss`, {});
  assert.equal(dismissed.data.snapshot.suggestions.length, 0);

  // Checking again finds nothing new: added and dismissed things are remembered.
  const again = await parent('POST', `/api/connections/${snap.connections[0].id}/sync`, {});
  assert.equal(again.data.added, 0);
  assert.equal(again.data.snapshot.suggestions.length, 0);
});

test('calendar link: things already in the plan are not suggested, and changes can be made before adding', async () => {
  const { parent, byName } = await family();
  const when = in10Days(15);
  const date = `${when.slice(0, 4)}-${when.slice(4, 6)}-${when.slice(6, 8)}`;
  await parent('POST', '/api/items', { kind: 'event', title: 'Soccer game', date, time: '15:00' });
  const url = 'https://team.example/soccer.ics';
  calendars.set(url, ics([['UID:t1', 'SUMMARY:Soccer game', `DTSTART:${when}`], ['UID:t2', 'SUMMARY:Team photo', `DTSTART:${in10Days(16)}`]]));
  const res = await parent('POST', '/api/connections/ics', { url, label: 'Soccer team' });
  assert.deepEqual(res.data.snapshot.suggestions.map((s) => s.proposal.title), ['Team photo']);
  const photo = res.data.snapshot.suggestions[0];
  const added = await parent('POST', `/api/suggestions/${photo.id}/accept`, { overrides: { forIds: [byName.Kai.id], responsibleId: byName.Pat.id, title: 'Soccer team photo' } });
  const item = added.data.snapshot.items.find((i) => i.id === added.data.itemId);
  assert.deepEqual([item.title, item.forIds, item.responsibleId], ['Soccer team photo', [byName.Kai.id], byName.Pat.id]);
});

test('calendar file: import once; add all; connections and suggestions are private to their owner', async () => {
  const { parent, byName } = await family();
  const text = ics([['UID:f1', 'SUMMARY:Parent conference', `DTSTART:${in10Days(16)}`], ['UID:f2', 'SUMMARY:Winter break starts', `DTSTART;VALUE=DATE:${in10Days().slice(0, 8)}`]], 'District calendar');
  assert.equal((await parent('POST', '/api/connections/file', { text: 'hello' })).status, 400);
  const res = await parent('POST', '/api/connections/file', { text });
  assert.equal(res.status, 201);
  assert.equal(res.data.snapshot.connections[0].kind, 'file');
  assert.equal(res.data.snapshot.suggestions.length, 2);

  // Grandma June can't see or touch Pat's connections.
  const june = client();
  await june('POST', '/api/join', { code: byName['Grandma June'].inviteCode });
  const juneSnap = (await june('GET', '/api/me')).data.snapshot;
  assert.equal(juneSnap.connections.length, 0);
  assert.equal(juneSnap.suggestions.length, 0);
  const connId = res.data.snapshot.connections[0].id;
  assert.equal((await june('DELETE', `/api/connections/${connId}`)).status, 404);
  assert.equal((await june('POST', `/api/suggestions/${res.data.snapshot.suggestions[0].id}/accept`, {})).status, 404);

  const all = await parent('POST', '/api/suggestions/accept-all', {});
  assert.equal(all.data.added, 2);
  assert.equal(all.data.snapshot.items.length, 2);
  const removed = await parent('DELETE', `/api/connections/${connId}`);
  assert.equal(removed.data.snapshot.connections.length, 0);
  assert.equal(removed.data.snapshot.items.length, 2, 'what was added stays');
});

test('Google: tap Connect, Google asks permission, Daymate reads the calendar and suggests', async () => {
  const { parent } = await family();
  const start = await parent('GET', '/api/connect/google/start?kind=google-calendar');
  assert.equal(start.status, 302);
  const to = new URL(start.headers.get('location'));
  assert.equal(to.origin, 'https://accounts.google.com');
  assert.equal(to.searchParams.get('client_id'), 'test-client');
  assert.match(to.searchParams.get('scope'), /calendar\.readonly/);
  assert.equal(to.searchParams.get('access_type'), 'offline');
  assert.match(to.searchParams.get('redirect_uri'), /\/api\/connect\/google\/callback$/);
  const state = to.searchParams.get('state');

  const forged = await fetch(`${base}/api/connect/google/callback?code=good-code&state=made-up`, { redirect: 'manual' });
  assert.match(forged.headers.get('location'), /error=bad_state/);
  const denied = await fetch(`${base}/api/connect/google/callback?error=access_denied&state=${state}`, { redirect: 'manual' });
  assert.match(denied.headers.get('location'), /error=google_denied/);

  pushes.length = 0;
  const back = await fetch(`${base}/api/connect/google/callback?code=good-code&state=${state}`, { redirect: 'manual' });
  assert.match(back.headers.get('location'), /#\/connect\?connected=google-calendar&found=1/);
  const snap = (await parent('GET', '/api/me')).data.snapshot;
  const conn = snap.connections.find((c) => c.kind === 'google-calendar');
  assert.equal(conn.account, 'pat@example.com');
  assert.equal(snap.suggestions[0].proposal.title, 'Kai piano recital');
  assert.equal(snap.suggestions[0].proposal.location, 'Hall');
  const reuse = await fetch(`${base}/api/connect/google/callback?code=good-code&state=${state}`, { redirect: 'manual' });
  assert.match(reuse.headers.get('location'), /error=bad_state/, 'a permission link works once');
});

test('importing the same file twice, or the same event from two calendars, suggests it once', async () => {
  const { parent } = await family();
  const text = ics([['UID:r1', 'SUMMARY:Spring concert', `DTSTART:${in10Days(18)}`]], 'Concerts');
  await parent('POST', '/api/connections/file', { text });
  const again = await parent('POST', '/api/connections/file', { text });
  assert.equal(again.data.added, 0);
  assert.equal(again.data.snapshot.connections.length, 1, 'the same file updates the one already listed');
  const url = 'https://district.example/all.ics';
  calendars.set(url, ics([['UID:other-uid', 'SUMMARY:Spring concert', `DTSTART:${in10Days(18)}`]]));
  const link = await parent('POST', '/api/connections/ics', { url });
  assert.equal(link.data.added, 0);
  assert.equal(link.data.snapshot.suggestions.length, 1);
});
