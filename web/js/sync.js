// Offline support for server mode.
//
// Families check Daymate in school pickup lines, parking garages and on bad
// hotel Wi-Fi. So in server mode:
//
//   1. Every plan the server sends is also saved on this device. If the server
//      can't be reached when the app opens, that saved plan is shown, with a
//      calm "Offline" line at the top saying how old it is.
//   2. While offline, the three things people do in a hurry still work, and
//      are saved in an outbox: ticking something off, adding something, and
//      pickup updates ("I'm here"). Everything else says it needs a connection.
//   3. When the connection comes back (the browser says so, the app comes back
//      to the front, or a quiet retry every 15 seconds), the outbox is sent in
//      order and the fresh plan replaces the saved one.
//   4. While online, the plan refreshes itself every minute and whenever the
//      app comes back to the front, so an answer to "can you take this?" shows
//      up without anyone pulling to refresh.
//
// The saved plan is cleared on sign out. Nothing here is used in on-device
// (preview) mode, where the family lives on the device anyway.

import { RepoError } from './repo/local.js';
import { sanitizeItem, PICKUP_STATUS } from './core/family.js';
import { understandText as rulesUnderstand } from './core/understand.js';

const SNAPSHOT_KEY = 'daymate:snapshot:v1';
const OUTBOX_KEY = 'daymate:outbox:v1';
const RETRY_MS = 15_000;
const REFRESH_MS = 60_000;

const read = (key, fallback) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: offline support just won't persist.
  }
};
const copy = (v) => (v == null ? null : JSON.parse(JSON.stringify(v)));

export function saveSnapshot(snapshot) {
  if (snapshot) write(SNAPSHOT_KEY, { snapshot, savedAt: new Date().toISOString() });
  else write(SNAPSHOT_KEY, null);
}

/** { snapshot, savedAt } or null. */
export function savedSnapshot() {
  const saved = read(SNAPSHOT_KEY, null);
  return saved && saved.snapshot && saved.snapshot.meId ? saved : null;
}

export function outbox() {
  const list = read(OUTBOX_KEY, []);
  return Array.isArray(list) ? list : [];
}

function setOutbox(list) {
  write(OUTBOX_KEY, list.length ? list : null);
}

/** Forget everything this device saved about the family (sign out, delete). */
export function clearOffline() {
  write(SNAPSHOT_KEY, null);
  write(OUTBOX_KEY, null);
}

const tempId = () => `tmp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const isTemp = (id) => typeof id === 'string' && id.startsWith('tmp-');

// ---------- applying a change to the saved plan (what the server would do) ----------

function applyLocally(data, op) {
  const me = data.meId;
  if (op.type === 'addItem') {
    const fields = op.args[0];
    const item = sanitizeItem(fields, data.members.map((m) => m.id));
    data.items.push({
      ...item, id: op.tempId, done: false, doneAt: null, doneBy: null, source: fields.source || 'form',
      createdBy: me, createdAt: new Date().toISOString(), pending: true,
    });
    return op.tempId;
  }
  const item = data.items.find((i) => i.id === op.args[0]);
  if (!item) return null;
  if (op.type === 'updateItem') {
    const { done, date } = op.args[1];
    if ((item.repeat || 'none') !== 'none' && date) {
      const set = new Set(item.doneDates || []);
      if (done) set.add(date);
      else set.delete(date);
      item.doneDates = [...set].sort();
    } else {
      item.done = done === true;
      item.doneAt = item.done ? new Date().toISOString() : null;
      item.doneBy = item.done ? me : null;
    }
  } else if (op.type === 'pickupStatus') {
    const { status, date } = op.args[1];
    const day = (item.repeat || 'none') === 'none' ? item.date : date;
    Object.assign(item, { pickupStatus: status, pickupStatusAt: new Date().toISOString(), pickupStatusDate: day, pickupStatusBy: me });
    if (status === 'done') {
      if ((item.repeat || 'none') !== 'none') item.doneDates = [...new Set([...(item.doneDates || []), day])].sort();
      else Object.assign(item, { done: true, doneAt: new Date().toISOString(), doneBy: me });
    }
  }
  item.pending = true;
  return item.id;
}

/** Can this call be saved for later? */
function queueable(name, args) {
  if (name === 'addItem') return true;
  if (name === 'updateItem') return Object.keys(args[1] || {}).every((k) => k === 'done' || k === 'date');
  if (name === 'pickupStatus') return PICKUP_STATUS.includes(args[1]?.status);
  return false;
}

/**
 * Wrap the server repo so the app keeps working without a connection.
 * store: the app store (for the current plan and connection state).
 * onChange(): called when the connection or the plan changes on its own.
 */
export function createSyncedRepo(remote, store, { onChange = () => {}, onSynced = () => {} } = {}) {
  let retryTimer = null;
  let refreshTimer = null;
  let flushing = null;

  function goOffline() {
    if (store.connection === 'offline') return;
    store.connection = 'offline';
    store.pending = outbox().length;
    scheduleRetry();
    onChange();
  }

  function scheduleRetry() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => tryReconnect(), RETRY_MS);
  }

  /** Save a change for later and show it right away. */
  function enqueue(name, args) {
    const data = copy(store.data);
    const op = { type: name, args: copy(args), tempId: name === 'addItem' ? tempId() : undefined, at: new Date().toISOString() };
    const itemId = applyLocally(data, op);
    if (itemId == null) throw new RepoError('item_not_found', 404);
    const list = outbox();
    list.push(op);
    setOutbox(list);
    store.pending = list.length;
    saveSnapshot(data);
    store.savedAt = store.savedAt || new Date().toISOString();
    return { snapshot: data, itemId, queued: true };
  }

  /** Send the outbox in order. Returns { sent, dropped }. */
  async function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      const ids = new Map(); // temporary id -> real id
      let sent = 0;
      let dropped = 0;
      let list = outbox();
      while (list.length) {
        const op = list[0];
        const args = copy(op.args);
        if (op.type !== 'addItem') args[0] = ids.get(args[0]) || args[0];
        if (op.type !== 'addItem' && isTemp(args[0])) {
          dropped++; // it was about an item that never reached the server
        } else {
          try {
            const res = await remote[op.type](...args);
            if (op.type === 'addItem' && res?.itemId) ids.set(op.tempId, res.itemId);
            sent++;
          } catch (err) {
            if (err.code === 'offline') throw err; // still offline: keep the rest
            dropped++; // the server said no (deleted, not allowed): let it go
          }
        }
        list = outbox().slice(1);
        setOutbox(list);
        store.pending = list.length;
      }
      return { sent, dropped };
    })();
    try {
      return await flushing;
    } finally {
      flushing = null;
    }
  }

  /** Is the server back? If so, send the outbox and load the fresh plan. */
  async function tryReconnect() {
    clearTimeout(retryTimer);
    try {
      const result = await flush();
      const snapshot = await remote.load();
      store.data = snapshot;
      saveSnapshot(snapshot);
      store.savedAt = new Date().toISOString();
      const wasOffline = store.connection === 'offline';
      store.connection = 'online';
      store.pending = 0;
      onChange();
      if (wasOffline || result.sent || result.dropped) onSynced(result);
      return true;
    } catch (err) {
      if (err.code === 'offline') {
        goOffline();
        scheduleRetry();
      }
      return false;
    }
  }

  /** Quietly fetch the latest plan while online. */
  async function refreshQuietly() {
    if (store.connection === 'offline') return tryReconnect();
    if (document.visibilityState === 'hidden' || !store.data) return false;
    try {
      const snapshot = await remote.load();
      if (!snapshot) return false;
      const changed = JSON.stringify(snapshot) !== JSON.stringify(store.data);
      store.data = snapshot;
      saveSnapshot(snapshot);
      store.savedAt = new Date().toISOString();
      if (changed) onChange({ quiet: true });
      return changed;
    } catch (err) {
      if (err.code === 'offline') goOffline();
      return false;
    }
  }

  function start() {
    window.addEventListener('online', () => tryReconnect());
    window.addEventListener('offline', () => goOffline());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshQuietly();
    });
    clearInterval(refreshTimer);
    refreshTimer = setInterval(() => refreshQuietly(), REFRESH_MS);
    if (store.connection === 'offline') scheduleRetry();
    else if (outbox().length) tryReconnect();
  }

  const wrapped = {
    ...remote,
    start,
    tryReconnect,
    refreshQuietly,

    async load() {
      const snapshot = await remote.load();
      if (snapshot) {
        saveSnapshot(snapshot);
        store.savedAt = new Date().toISOString();
      } else {
        clearOffline();
      }
      return snapshot;
    },

    // Reading a typed or spoken sentence works offline with the built-in rules.
    async understandText(text, ctx) {
      if (store.connection !== 'offline') {
        try {
          return await remote.understandText(text, ctx);
        } catch (err) {
          if (err.code !== 'offline') throw err;
          goOffline();
        }
      }
      return { proposals: [rulesUnderstand(text, ctx)], engine: 'rules' };
    },

    async signOut() {
      const res = await remote.signOut();
      clearOffline();
      return res;
    },
    async signOutEverywhere() {
      const res = await remote.signOutEverywhere();
      clearOffline();
      return res;
    },
    async deleteAll() {
      const res = await remote.deleteAll();
      clearOffline();
      return res;
    },
  };

  // Every other call: try the server; if it can't be reached, queue what can wait.
  const passThrough = ['load', 'understandText', 'signOut', 'signOutEverywhere', 'deleteAll', 'start', 'tryReconnect', 'refreshQuietly'];
  for (const [name, fn] of Object.entries(remote)) {
    if (typeof fn !== 'function' || passThrough.includes(name)) continue;
    wrapped[name] = async (...args) => {
      if (store.connection === 'offline') {
        if (queueable(name, args)) return enqueue(name, args);
        throw new RepoError('offline');
      }
      if (args[0] && isTemp(args[0])) throw new RepoError('pending_sync');
      try {
        const res = await fn(...args);
        if (res?.snapshot) {
          saveSnapshot(res.snapshot);
          store.savedAt = new Date().toISOString();
        }
        return res;
      } catch (err) {
        if (err.code !== 'offline') throw err;
        goOffline();
        if (queueable(name, args)) return enqueue(name, args);
        throw err;
      }
    };
  }
  return wrapped;
}
