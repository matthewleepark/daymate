// The database layer.
//
// Daymate uses SQLite through Node's built-in `node:sqlite` module, so there is
// nothing extra to install. SQLite keeps the whole database in one file
// (data/daymate.db by default), which is perfect for a prototype and easy to
// swap for Postgres later: only this file talks SQL.

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS households (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  checkin_time  TEXT NOT NULL DEFAULT '07:30',
  time_zone     TEXT NOT NULL DEFAULT 'UTC',
  language      TEXT NOT NULL DEFAULT 'en',
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
  id            TEXT PRIMARY KEY,
  household_id  TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL,
  color         TEXT NOT NULL,
  access        TEXT NOT NULL,
  is_manager    INTEGER NOT NULL DEFAULT 0,
  invite_code   TEXT UNIQUE,
  invite_expires_at TEXT,
  feed_token    TEXT UNIQUE,
  contact       TEXT,
  phone         TEXT,
  joined_at     TEXT,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS members_by_household ON members(household_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash    TEXT PRIMARY KEY,
  member_id     TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id              TEXT PRIMARY KEY,
  household_id    TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL,
  title           TEXT NOT NULL,
  date            TEXT,
  time            TEXT,
  end_time        TEXT,
  time_label      TEXT,
  location        TEXT,
  for_ids         TEXT NOT NULL DEFAULT '[]',
  responsible_id  TEXT,
  remind          TEXT NOT NULL DEFAULT 'none',
  notes           TEXT,
  done            INTEGER NOT NULL DEFAULT 0,
  done_at         TEXT,
  done_by         TEXT,
  source          TEXT,
  created_by      TEXT,
  repeat          TEXT NOT NULL DEFAULT 'none',
  repeat_until    TEXT,
  skip_dates      TEXT NOT NULL DEFAULT '[]',
  done_dates      TEXT NOT NULL DEFAULT '[]',
  ask_to          TEXT,
  ask_by          TEXT,
  ask_at          TEXT,
  ask_note        TEXT,
  ask_date        TEXT,
  pickup_status       TEXT,
  pickup_status_at    TEXT,
  pickup_status_date  TEXT,
  pickup_status_by    TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS items_by_household_date ON items(household_id, date);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint      TEXT PRIMARY KEY,
  member_id     TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  p256dh        TEXT NOT NULL,
  auth          TEXT NOT NULL,
  user_agent    TEXT,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS push_by_member ON push_subscriptions(member_id);

-- Calendars and inboxes a person connected (a calendar link, a file, Google).
CREATE TABLE IF NOT EXISTS connections (
  id            TEXT PRIMARY KEY,
  household_id  TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  member_id     TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL,           -- 'ics' | 'file' | 'google-calendar' | 'gmail'
  provider      TEXT NOT NULL,           -- 'google' | 'apple' | 'outlook' | 'school' | 'other'
  label         TEXT NOT NULL,
  account       TEXT,                    -- e-mail address shown to the person, if any
  secret        TEXT,                    -- encrypted link or refresh token (never sent to the app)
  status        TEXT NOT NULL DEFAULT 'ok',
  last_error    TEXT,
  last_sync_at  TEXT,
  event_count   INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS connections_by_member ON connections(member_id);

-- Things Daymate found in a connection, waiting for the person to say yes or no.
CREATE TABLE IF NOT EXISTS suggestions (
  id             TEXT PRIMARY KEY,
  household_id   TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  member_id      TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  connection_id  TEXT,
  source_key     TEXT NOT NULL,
  proposal       TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'new',   -- 'new' | 'added' | 'dismissed'
  item_id        TEXT,
  created_at     TEXT NOT NULL,
  decided_at     TEXT,
  UNIQUE (member_id, source_key)
);
CREATE INDEX IF NOT EXISTS suggestions_by_member ON suggestions(member_id, status);

CREATE TABLE IF NOT EXISTS sent_notifications (
  key           TEXT PRIMARY KEY,
  sent_at       TEXT NOT NULL
);
`;

// Columns added after the first release. Each is applied only when missing,
// so a database created by an older version keeps working.
const MIGRATIONS = [
  ['households', 'time_zone', "TEXT NOT NULL DEFAULT 'UTC'"],
  ['households', 'language', "TEXT NOT NULL DEFAULT 'en'"],
  ['members', 'feed_token', 'TEXT'],
  ['members', 'invite_expires_at', 'TEXT'],
  ['items', 'repeat', "TEXT NOT NULL DEFAULT 'none'"],
  ['items', 'repeat_until', 'TEXT'],
  ['items', 'skip_dates', "TEXT NOT NULL DEFAULT '[]'"],
  ['items', 'done_dates', "TEXT NOT NULL DEFAULT '[]'"],
  ['members', 'phone', 'TEXT'],
  ['items', 'ask_to', 'TEXT'],
  ['items', 'ask_by', 'TEXT'],
  ['items', 'ask_at', 'TEXT'],
  ['items', 'ask_note', 'TEXT'],
  ['items', 'ask_date', 'TEXT'],
  ['items', 'pickup_status', 'TEXT'],
  ['items', 'pickup_status_at', 'TEXT'],
  ['items', 'pickup_status_date', 'TEXT'],
  ['items', 'pickup_status_by', 'TEXT'],
];

function migrate(db) {
  for (const [table, column, type] of MIGRATIONS) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS members_feed_token ON members(feed_token)');
}

const nowIso = () => new Date().toISOString();

/** One corrupt row must never lock the whole family out. */
function safeJson(text, fallback) {
  try {
    const v = JSON.parse(text || 'null');
    return Array.isArray(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function householdFromRow(r) {
  return { id: r.id, name: r.name, checkinTime: r.checkin_time, timeZone: r.time_zone || 'UTC', language: r.language || 'en', createdAt: r.created_at };
}

function memberFromRow(r) {
  return {
    id: r.id,
    householdId: r.household_id,
    name: r.name,
    role: r.role,
    color: r.color,
    access: r.access,
    isManager: r.is_manager === 1,
    inviteCode: r.invite_code,
    inviteExpiresAt: r.invite_expires_at,
    feedToken: r.feed_token,
    contact: r.contact,
    phone: r.phone || null,
    joined: Boolean(r.joined_at),
    createdAt: r.created_at,
  };
}

function itemFromRow(r) {
  return {
    id: r.id,
    householdId: r.household_id,
    kind: r.kind,
    title: r.title,
    date: r.date,
    time: r.time,
    endTime: r.end_time,
    timeLabel: r.time_label,
    location: r.location,
    forIds: safeJson(r.for_ids, []),
    responsibleId: r.responsible_id,
    remind: r.remind,
    notes: r.notes,
    done: r.done === 1,
    doneAt: r.done_at,
    doneBy: r.done_by,
    source: r.source,
    createdBy: r.created_by,
    repeat: r.repeat || 'none',
    repeatUntil: r.repeat_until,
    skipDates: safeJson(r.skip_dates, []),
    doneDates: safeJson(r.done_dates, []),
    askTo: r.ask_to || null,
    askBy: r.ask_by || null,
    askAt: r.ask_at || null,
    askNote: r.ask_note || null,
    askDate: r.ask_date || null,
    pickupStatus: r.pickup_status || null,
    pickupStatusAt: r.pickup_status_at || null,
    pickupStatusDate: r.pickup_status_date || null,
    pickupStatusBy: r.pickup_status_by || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function connectionFromRow(r) {
  return {
    id: r.id,
    householdId: r.household_id,
    memberId: r.member_id,
    kind: r.kind,
    provider: r.provider,
    label: r.label,
    account: r.account,
    secret: r.secret,
    status: r.status,
    lastError: r.last_error,
    lastSyncAt: r.last_sync_at,
    eventCount: r.event_count,
    createdAt: r.created_at,
  };
}

function suggestionFromRow(r) {
  let proposal = {};
  try {
    proposal = JSON.parse(r.proposal);
  } catch {
    proposal = {};
  }
  return {
    id: r.id, householdId: r.household_id, memberId: r.member_id, connectionId: r.connection_id,
    sourceKey: r.source_key, proposal, status: r.status, itemId: r.item_id, createdAt: r.created_at,
  };
}

export function openDatabase(file = ':memory:') {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  migrate(db);
  return createRepository(db);
}

/** Every query the app needs, behind plain functions. */
function createRepository(db) {
  let inTransaction = false;
  const sql = (text) => db.prepare(text);
  const q = {
    insertHousehold: sql('INSERT INTO households (id, name, checkin_time, time_zone, language, created_at) VALUES (?, ?, ?, ?, ?, ?)'),
    getHousehold: sql('SELECT * FROM households WHERE id = ?'),
    listHouseholds: sql('SELECT * FROM households'),
    updateHousehold: sql('UPDATE households SET name = ?, checkin_time = ?, time_zone = ?, language = ? WHERE id = ?'),
    deleteHousehold: sql('DELETE FROM households WHERE id = ?'),

    insertMember: sql(`INSERT INTO members (id, household_id, name, role, color, access, is_manager, invite_code, invite_expires_at, contact, joined_at, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    getMember: sql('SELECT * FROM members WHERE id = ?'),
    listMembers: sql('SELECT * FROM members WHERE household_id = ? ORDER BY created_at, rowid'),
    memberByCode: sql('SELECT * FROM members WHERE invite_code = ?'),
    updateMember: sql('UPDATE members SET name = ?, role = ?, color = ?, access = ?, is_manager = ?, contact = ? WHERE id = ?'),
    setInviteCode: sql('UPDATE members SET invite_code = ?, invite_expires_at = ? WHERE id = ?'),
    countManagers: sql('SELECT COUNT(*) AS n FROM members WHERE household_id = ? AND is_manager = 1'),
    itemsMentioning: sql(`SELECT id, for_ids, done_by, created_by FROM items WHERE household_id = ? AND (for_ids LIKE ? OR done_by = ? OR created_by = ?)`),
    rewriteItemPeople: sql('UPDATE items SET for_ids = ?, done_by = ?, created_by = ? WHERE id = ?'),
    setFeedToken: sql('UPDATE members SET feed_token = ? WHERE id = ?'),
    setPhone: sql('UPDATE members SET phone = ? WHERE id = ?'),
    memberByFeedToken: sql('SELECT * FROM members WHERE feed_token = ?'),
    markJoined: sql('UPDATE members SET joined_at = COALESCE(joined_at, ?) WHERE id = ?'),
    deleteMember: sql('DELETE FROM members WHERE id = ?'),

    insertSession: sql('INSERT INTO sessions (token_hash, member_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    getSession: sql('SELECT * FROM sessions WHERE token_hash = ?'),
    deleteSession: sql('DELETE FROM sessions WHERE token_hash = ?'),
    deleteSessionsForMember: sql('DELETE FROM sessions WHERE member_id = ?'),
    deleteExpiredSessions: sql('DELETE FROM sessions WHERE expires_at < ?'),

    insertItem: sql(`INSERT INTO items (id, household_id, kind, title, date, time, end_time, time_label, location, for_ids,
                       responsible_id, remind, notes, done, done_at, done_by, source, created_by,
                       repeat, repeat_until, skip_dates, done_dates, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    getItem: sql('SELECT * FROM items WHERE id = ?'),
    listItems: sql('SELECT * FROM items WHERE household_id = ? ORDER BY date, time'),
    updateItem: sql(`UPDATE items SET kind = ?, title = ?, date = ?, time = ?, end_time = ?, time_label = ?, location = ?,
                       for_ids = ?, responsible_id = ?, remind = ?, notes = ?, done = ?, done_at = ?, done_by = ?,
                       repeat = ?, repeat_until = ?, skip_dates = ?, done_dates = ?, updated_at = ?
                     WHERE id = ?`),
    deleteItem: sql('DELETE FROM items WHERE id = ?'),
    clearResponsible: sql('UPDATE items SET responsible_id = NULL WHERE responsible_id = ?'),
    clearAsksTo: sql('UPDATE items SET ask_to = NULL, ask_by = NULL, ask_at = NULL, ask_note = NULL, ask_date = NULL WHERE ask_to = ? OR ask_by = ?'),
    setAsk: sql('UPDATE items SET ask_to = ?, ask_by = ?, ask_at = ?, ask_note = ?, ask_date = ?, updated_at = ? WHERE id = ?'),
    setPickupStatus: sql('UPDATE items SET pickup_status = ?, pickup_status_at = ?, pickup_status_date = ?, pickup_status_by = ?, updated_at = ? WHERE id = ?'),

    upsertPush: sql(`INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?)
                     ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth`),
    deletePush: sql('DELETE FROM push_subscriptions WHERE endpoint = ?'),
    pushForMember: sql('SELECT * FROM push_subscriptions WHERE member_id = ?'),
    pushCountForMember: sql('SELECT COUNT(*) AS n FROM push_subscriptions WHERE member_id = ?'),
    insertConnection: sql(`INSERT INTO connections (id, household_id, member_id, kind, provider, label, account, secret, status, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ok', ?)`),
    getConnection: sql('SELECT * FROM connections WHERE id = ?'),
    listConnectionsForMember: sql('SELECT * FROM connections WHERE member_id = ? ORDER BY created_at'),
    listSyncableConnections: sql("SELECT * FROM connections WHERE kind != 'file' ORDER BY last_sync_at"),
    updateConnectionSync: sql('UPDATE connections SET status = ?, last_error = ?, last_sync_at = ?, event_count = ? WHERE id = ?'),
    updateConnectionSecret: sql('UPDATE connections SET secret = ? WHERE id = ?'),
    deleteConnection: sql('DELETE FROM connections WHERE id = ?'),
    insertSuggestion: sql(`INSERT OR IGNORE INTO suggestions (id, household_id, member_id, connection_id, source_key, proposal, status, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, 'new', ?)`),
    getSuggestion: sql('SELECT * FROM suggestions WHERE id = ?'),
    listSuggestions: sql("SELECT * FROM suggestions WHERE member_id = ? AND status = 'new' ORDER BY created_at, rowid"),
    decideSuggestion: sql('UPDATE suggestions SET status = ?, item_id = ?, decided_at = ? WHERE id = ?'),
    dropNewSuggestionsFor: sql("DELETE FROM suggestions WHERE connection_id = ? AND status = 'new'"),
    pruneOldSuggestions: sql("DELETE FROM suggestions WHERE status = 'new' AND json_extract(proposal, '$.date') < ? AND json_extract(proposal, '$.repeat') = 'none'"),
    wasSent: sql('SELECT 1 FROM sent_notifications WHERE key = ?'),
    markSent: sql('INSERT OR IGNORE INTO sent_notifications (key, sent_at) VALUES (?, ?)'),
    pruneSent: sql('DELETE FROM sent_notifications WHERE sent_at < ?'),
  };

  const repo = {
    /** Run several writes as one all-or-nothing unit. */
    transaction(fn) {
      if (inTransaction) return fn(); // nested: join the outer transaction
      inTransaction = true;
      db.exec('BEGIN');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      } finally {
        inTransaction = false;
      }
    },

    // Households
    createHousehold({ id, name, checkinTime = '07:30', timeZone = 'UTC', language = 'en' }) {
      q.insertHousehold.run(id, name, checkinTime, timeZone, language, nowIso());
      return repo.getHousehold(id);
    },
    getHousehold(id) {
      const r = q.getHousehold.get(id);
      return r ? householdFromRow(r) : null;
    },
    listHouseholds() {
      return q.listHouseholds.all().map(householdFromRow);
    },
    updateHousehold(id, { name, checkinTime, timeZone, language }) {
      const h = repo.getHousehold(id);
      q.updateHousehold.run(name ?? h.name, checkinTime ?? h.checkinTime, timeZone ?? h.timeZone, language ?? h.language, id);
      return repo.getHousehold(id);
    },
    deleteHousehold(id) {
      q.deleteHousehold.run(id); // members, sessions and items cascade
    },

    // Members
    addMember(m) {
      q.insertMember.run(
        m.id, m.householdId, m.name, m.role, m.color, m.access, m.isManager ? 1 : 0,
        m.inviteCode ?? null, m.inviteExpiresAt ?? null, m.contact ?? null, m.joined ? nowIso() : null, nowIso(),
      );
      return repo.getMember(m.id);
    },
    getMember(id) {
      const r = q.getMember.get(id);
      return r ? memberFromRow(r) : null;
    },
    listMembers(householdId) {
      return q.listMembers.all(householdId).map(memberFromRow);
    },
    memberByInviteCode(code) {
      const r = q.memberByCode.get(code);
      return r ? memberFromRow(r) : null;
    },
    updateMember(id, m) {
      q.updateMember.run(m.name, m.role, m.color, m.access, m.isManager ? 1 : 0, m.contact ?? null, id);
      return repo.getMember(id);
    },
    countManagers(householdId) {
      return q.countManagers.get(householdId).n;
    },
    /** code = null clears the invite (used when a code is spent). */
    setInviteCode(id, code, expiresAt = null) {
      q.setInviteCode.run(code, expiresAt, id);
    },
    setFeedToken(id, token) {
      q.setFeedToken.run(token, id);
    },
    setPhone(id, phone) {
      q.setPhone.run(phone ?? null, id);
    },
    memberByFeedToken(token) {
      const r = q.memberByFeedToken.get(token);
      return r ? memberFromRow(r) : null;
    },
    markJoined(id) {
      q.markJoined.run(nowIso(), id);
    },
    removeMember(id) {
      const member = repo.getMember(id);
      if (!member) return;
      repo.transaction(() => {
        q.clearResponsible.run(id);
        q.clearAsksTo.run(id, id);
        for (const row of q.itemsMentioning.all(member.householdId, `%${id}%`, id, id)) {
          const forIds = safeJson(row.for_ids, []).filter((x) => x !== id);
          q.rewriteItemPeople.run(JSON.stringify(forIds), row.done_by === id ? null : row.done_by, row.created_by === id ? null : row.created_by, row.id);
        }
        q.deleteMember.run(id); // sessions and push subscriptions cascade
      });
    },

    // Sessions
    createSession(tokenHash, memberId, expiresAt) {
      q.insertSession.run(tokenHash, memberId, nowIso(), expiresAt);
    },
    getSession(tokenHash) {
      const r = q.getSession.get(tokenHash);
      return r ? { memberId: r.member_id, expiresAt: r.expires_at } : null;
    },
    deleteSession(tokenHash) {
      q.deleteSession.run(tokenHash);
    },
    deleteSessionsForMember(memberId) {
      q.deleteSessionsForMember.run(memberId);
    },
    deleteExpiredSessions() {
      q.deleteExpiredSessions.run(nowIso());
    },

    // Items
    addItem(it) {
      const now = nowIso();
      q.insertItem.run(
        it.id, it.householdId, it.kind, it.title, it.date ?? null, it.time ?? null, it.endTime ?? null, it.timeLabel ?? null, it.location ?? null,
        JSON.stringify(it.forIds || []), it.responsibleId ?? null, it.remind || 'none', it.notes ?? null,
        it.done ? 1 : 0, it.doneAt ?? null, it.doneBy ?? null, it.source ?? null, it.createdBy ?? null,
        it.repeat || 'none', it.repeatUntil ?? null, JSON.stringify(it.skipDates || []), JSON.stringify(it.doneDates || []), now, now,
      );
      return repo.getItem(it.id);
    },
    getItem(id) {
      const r = q.getItem.get(id);
      return r ? itemFromRow(r) : null;
    },
    listItems(householdId) {
      return q.listItems.all(householdId).map(itemFromRow);
    },
    updateItem(id, it) {
      q.updateItem.run(
        it.kind, it.title, it.date ?? null, it.time ?? null, it.endTime ?? null, it.timeLabel ?? null, it.location ?? null, JSON.stringify(it.forIds || []),
        it.responsibleId ?? null, it.remind || 'none', it.notes ?? null, it.done ? 1 : 0, it.doneAt ?? null, it.doneBy ?? null,
        it.repeat || 'none', it.repeatUntil ?? null, JSON.stringify(it.skipDates || []), JSON.stringify(it.doneDates || []),
        nowIso(), id,
      );
      return repo.getItem(id);
    },
    removeItem(id) {
      q.deleteItem.run(id);
    },
    /** A "can you take this?" request. Pass null for `to` to clear it. */
    setAsk(id, { to = null, by = null, note = null, date = null } = {}) {
      q.setAsk.run(to, to ? by : null, to ? nowIso() : null, to ? note : null, to ? date : null, nowIso(), id);
      return repo.getItem(id);
    },
    setPickupStatus(id, { status = null, date = null, by = null } = {}) {
      q.setPickupStatus.run(status, status ? nowIso() : null, status ? date : null, status ? by : null, nowIso(), id);
      return repo.getItem(id);
    },

    // Push subscriptions and the "already sent" log
    savePushSubscription({ endpoint, memberId, p256dh, auth, userAgent }) {
      q.upsertPush.run(endpoint, memberId, p256dh, auth, userAgent ?? null, nowIso());
    },
    deletePushSubscription(endpoint) {
      q.deletePush.run(endpoint);
    },
    pushSubscriptionsFor(memberId) {
      return q.pushForMember.all(memberId).map((r) => ({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }));
    },
    hasPushSubscription(memberId) {
      return q.pushCountForMember.get(memberId).n > 0;
    },
    wasSent(key) {
      return Boolean(q.wasSent.get(key));
    },
    markSent(key) {
      q.markSent.run(key, nowIso());
    },
    pruneSent(olderThanIso) {
      q.pruneSent.run(olderThanIso);
    },

    // Connections (calendars and inboxes)
    addConnection(c) {
      q.insertConnection.run(c.id, c.householdId, c.memberId, c.kind, c.provider, c.label, c.account ?? null, c.secret ?? null, nowIso());
      return repo.getConnection(c.id);
    },
    getConnection(id) {
      const r = q.getConnection.get(id);
      return r ? connectionFromRow(r) : null;
    },
    listConnections(memberId) {
      return q.listConnectionsForMember.all(memberId).map(connectionFromRow);
    },
    listSyncableConnections() {
      return q.listSyncableConnections.all().map(connectionFromRow);
    },
    markConnectionSynced(id, { status = 'ok', error = null, count = 0 } = {}) {
      q.updateConnectionSync.run(status, error, nowIso(), count, id);
    },
    setConnectionSecret(id, secret) {
      q.updateConnectionSecret.run(secret, id);
    },
    removeConnection(id) {
      repo.transaction(() => {
        q.dropNewSuggestionsFor.run(id);
        q.deleteConnection.run(id);
      });
    },

    // Suggestions
    /** Returns true when it is new (the same source_key is never suggested twice). */
    addSuggestion(sg) {
      const res = q.insertSuggestion.run(sg.id, sg.householdId, sg.memberId, sg.connectionId ?? null, sg.sourceKey, JSON.stringify(sg.proposal), nowIso());
      return res.changes > 0;
    },
    getSuggestion(id) {
      const r = q.getSuggestion.get(id);
      return r ? suggestionFromRow(r) : null;
    },
    listSuggestions(memberId) {
      return q.listSuggestions.all(memberId).map(suggestionFromRow);
    },
    decideSuggestion(id, status, itemId = null) {
      q.decideSuggestion.run(status, itemId, nowIso(), id);
    },
    pruneOldSuggestions(today) {
      q.pruneOldSuggestions.run(today);
    },

    close() {
      db.close();
    },
  };
  return repo;
}
