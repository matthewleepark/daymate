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
  contact       TEXT,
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
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS items_by_household_date ON items(household_id, date);
`;

const nowIso = () => new Date().toISOString();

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
    contact: r.contact,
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
    forIds: JSON.parse(r.for_ids),
    responsibleId: r.responsible_id,
    remind: r.remind,
    notes: r.notes,
    done: r.done === 1,
    doneAt: r.done_at,
    doneBy: r.done_by,
    source: r.source,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function openDatabase(file = ':memory:') {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return createRepository(db);
}

/** Every query the app needs, behind plain functions. */
function createRepository(db) {
  const sql = (text) => db.prepare(text);
  const q = {
    insertHousehold: sql('INSERT INTO households (id, name, checkin_time, created_at) VALUES (?, ?, ?, ?)'),
    getHousehold: sql('SELECT * FROM households WHERE id = ?'),
    updateHousehold: sql('UPDATE households SET name = ?, checkin_time = ? WHERE id = ?'),
    deleteHousehold: sql('DELETE FROM households WHERE id = ?'),

    insertMember: sql(`INSERT INTO members (id, household_id, name, role, color, access, is_manager, invite_code, contact, joined_at, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    getMember: sql('SELECT * FROM members WHERE id = ?'),
    listMembers: sql('SELECT * FROM members WHERE household_id = ? ORDER BY created_at, rowid'),
    memberByCode: sql('SELECT * FROM members WHERE invite_code = ?'),
    updateMember: sql('UPDATE members SET name = ?, role = ?, color = ?, access = ?, contact = ? WHERE id = ?'),
    setInviteCode: sql('UPDATE members SET invite_code = ? WHERE id = ?'),
    markJoined: sql('UPDATE members SET joined_at = COALESCE(joined_at, ?) WHERE id = ?'),
    deleteMember: sql('DELETE FROM members WHERE id = ?'),

    insertSession: sql('INSERT INTO sessions (token_hash, member_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    getSession: sql('SELECT * FROM sessions WHERE token_hash = ?'),
    deleteSession: sql('DELETE FROM sessions WHERE token_hash = ?'),
    deleteSessionsForMember: sql('DELETE FROM sessions WHERE member_id = ?'),
    deleteExpiredSessions: sql('DELETE FROM sessions WHERE expires_at < ?'),

    insertItem: sql(`INSERT INTO items (id, household_id, kind, title, date, time, end_time, time_label, location, for_ids,
                       responsible_id, remind, notes, done, done_at, done_by, source, created_by, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    getItem: sql('SELECT * FROM items WHERE id = ?'),
    listItems: sql('SELECT * FROM items WHERE household_id = ? ORDER BY date, time'),
    updateItem: sql(`UPDATE items SET kind = ?, title = ?, date = ?, time = ?, end_time = ?, time_label = ?, location = ?,
                       for_ids = ?, responsible_id = ?, remind = ?, notes = ?, done = ?, done_at = ?, done_by = ?, updated_at = ?
                     WHERE id = ?`),
    deleteItem: sql('DELETE FROM items WHERE id = ?'),
    clearResponsible: sql('UPDATE items SET responsible_id = NULL WHERE responsible_id = ?'),
  };

  const repo = {
    /** Run several writes as one all-or-nothing unit. */
    transaction(fn) {
      db.exec('BEGIN');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    // Households
    createHousehold({ id, name, checkinTime = '07:30' }) {
      q.insertHousehold.run(id, name, checkinTime, nowIso());
      return repo.getHousehold(id);
    },
    getHousehold(id) {
      const r = q.getHousehold.get(id);
      return r ? { id: r.id, name: r.name, checkinTime: r.checkin_time, createdAt: r.created_at } : null;
    },
    updateHousehold(id, { name, checkinTime }) {
      q.updateHousehold.run(name, checkinTime, id);
      return repo.getHousehold(id);
    },
    deleteHousehold(id) {
      q.deleteHousehold.run(id); // members, sessions and items cascade
    },

    // Members
    addMember(m) {
      q.insertMember.run(
        m.id, m.householdId, m.name, m.role, m.color, m.access, m.isManager ? 1 : 0,
        m.inviteCode ?? null, m.contact ?? null, m.joined ? nowIso() : null, nowIso(),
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
      q.updateMember.run(m.name, m.role, m.color, m.access, m.contact ?? null, id);
      return repo.getMember(id);
    },
    setInviteCode(id, code) {
      q.setInviteCode.run(code, id);
    },
    markJoined(id) {
      q.markJoined.run(nowIso(), id);
    },
    removeMember(id) {
      repo.transaction(() => {
        q.clearResponsible.run(id);
        q.deleteMember.run(id);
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
        it.id, it.householdId, it.kind, it.title, it.date, it.time, it.endTime, it.timeLabel, it.location,
        JSON.stringify(it.forIds || []), it.responsibleId, it.remind || 'none', it.notes ?? null,
        it.done ? 1 : 0, it.doneAt ?? null, it.doneBy ?? null, it.source ?? null, it.createdBy ?? null, now, now,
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
        it.kind, it.title, it.date, it.time, it.endTime, it.timeLabel, it.location, JSON.stringify(it.forIds || []),
        it.responsibleId, it.remind || 'none', it.notes ?? null, it.done ? 1 : 0, it.doneAt ?? null, it.doneBy ?? null,
        nowIso(), id,
      );
      return repo.getItem(id);
    },
    removeItem(id) {
      q.deleteItem.run(id);
    },

    close() {
      db.close();
    },
  };
  return repo;
}
