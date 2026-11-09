// The app's memory: which family is loaded, who "me" is, and device settings.
//
// Picks where data lives when the app starts:
//   - If the Daymate server answers /api/health, use it (server mode).
//   - Otherwise (GitHub Pages, opened as a file...), save on this device.

import { createLocalRepo } from './repo/local.js';
import { createRemoteRepo } from './repo/remote.js';

const PREFS_KEY = 'daymate:prefs';
const MODE_KEY = 'daymate:mode';

function readPrefs() {
  const defaults = { lang: null, textSize: 'regular', reminderFilter: 'everyone' };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return defaults;
  }
}

function remember(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked: settings just won't persist.
  }
}

async function pickRepo() {
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const res = await fetch('./api/health', { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (res.ok && (res.headers.get('content-type') || '').includes('json')) {
        const health = await res.json();
        if (health.ok) {
          remember(MODE_KEY, 'server');
          return { repo: createRemoteRepo({ ai: Boolean(health.ai), push: Boolean(health.push) }), offline: false };
        }
      }
    } catch {
      // No server reachable.
    }
  }
  let lastMode = null;
  try {
    lastMode = localStorage.getItem(MODE_KEY);
  } catch {
    lastMode = null;
  }
  // This device used the server before: never quietly switch to on-device
  // storage (the family would seem to vanish). Show "can't reach Daymate" instead.
  if (lastMode === 'server') return { repo: createRemoteRepo({ ai: false }), offline: true };
  remember(MODE_KEY, 'local');
  return { repo: createLocalRepo(), offline: false };
}

export const store = {
  repo: null,
  data: null,
  offline: false,
  prefs: readPrefs(),

  async init() {
    const picked = await pickRepo();
    this.repo = picked.repo;
    this.offline = picked.offline;
    if (this.offline) return;
    try {
      this.data = await this.repo.load();
    } catch (err) {
      if (err.code === 'offline') this.offline = true;
      else throw err;
    }
  },

  async reload() {
    this.offline = false;
    await this.init();
  },

  get mode() { return this.repo?.mode; },
  get ai() { return Boolean(this.repo?.ai); },
  get pushAvailable() { return Boolean(this.repo?.push); },
  get household() { return this.data?.household || null; },
  get members() { return this.data?.members || []; },
  get items() { return this.data?.items || []; },
  get me() { return this.members.find((m) => m.id === this.data?.meId) || null; },
  member(id) { return this.members.find((m) => m.id === id) || null; },
  item(id) { return this.items.find((i) => i.id === id) || null; },
  isManager() { return Boolean(this.me?.isManager); },

  /** Can the current person change this item? (The server checks again.) */
  canEdit(item) {
    const me = this.me;
    if (!me) return false;
    return me.access === 'everything' || item.createdBy === me.id || item.responsibleId === me.id;
  },
  canMarkDone(item) {
    const me = this.me;
    return this.canEdit(item) || Boolean(me && (item.forIds.includes(me.id)));
  },

  /** Run a repo call and keep the snapshot it returns. */
  async apply(promise) {
    const result = await promise;
    if (result && typeof result === 'object' && 'snapshot' in result) this.data = result.snapshot;
    return result;
  },

  setPrefs(patch) {
    Object.assign(this.prefs, patch);
    remember(PREFS_KEY, JSON.stringify(this.prefs));
  },
};
