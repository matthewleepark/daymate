// The app's memory: which family is loaded, who "me" is, and device settings.
//
// Picks where data lives when the app starts:
//   - If the Daymate server answers /api/health, use it (server mode).
//   - Otherwise (GitHub Pages, opened as a file...), save on this device.

import { createLocalRepo } from './repo/local.js';
import { createRemoteRepo } from './repo/remote.js';
import { createSyncedRepo, savedSnapshot, outbox } from './sync.js';

const PREFS_KEY = 'daymate:prefs';
const MODE_KEY = 'daymate:mode';

function readPrefs() {
  const defaults = { lang: null, textSize: 'regular', reminderFilter: 'everyone', theme: 'auto' };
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
          return { repo: createRemoteRepo({ ai: Boolean(health.ai), push: Boolean(health.push) }), offline: false, server: true };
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
  // storage (the family would seem to vanish). Show the plan saved on this
  // device, or "can't reach Daymate" if there is none.
  if (lastMode === 'server') return { repo: createRemoteRepo({ ai: false, push: true }), offline: true, server: true };
  remember(MODE_KEY, 'local');
  return { repo: createLocalRepo(), offline: false };
}

export const store = {
  repo: null,
  data: null,
  offline: false, // true only when there is no server AND no saved plan (shows the offline screen)
  connection: 'online', // 'offline' when showing the plan saved on this device
  pending: 0, // changes waiting to be sent
  savedAt: null, // when the plan on screen came from the server
  prefs: readPrefs(),
  hooks: { onChange: () => {}, onSynced: () => {} },

  async init() {
    const picked = await pickRepo();
    this.offline = false;
    this.connection = 'online';
    this.repo = picked.server
      ? createSyncedRepo(picked.repo, this, { onChange: (o) => this.hooks.onChange(o), onSynced: (r) => this.hooks.onSynced(r) })
      : picked.repo;
    const useSaved = () => {
      const saved = savedSnapshot();
      if (!saved) return false;
      this.data = saved.snapshot;
      this.savedAt = saved.savedAt;
      this.connection = 'offline';
      this.pending = outbox().length;
      return true;
    };
    if (picked.offline) {
      if (!useSaved()) this.offline = true;
      return;
    }
    try {
      this.data = await this.repo.load();
    } catch (err) {
      if (err.code !== 'offline') throw err;
      if (!useSaved()) this.offline = true;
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
  get connections() { return this.data?.connections || []; },
  get suggestions() { return this.data?.suggestions || []; },
  get googleSignIn() { return Boolean(this.data?.googleSignIn); },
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

  /** Can this person be put in charge of the item? Same rule as the server. */
  takeProblem(person, item) {
    if (!person) return 'member_not_found';
    if (person.access !== 'own') return null;
    if (item.kind === 'pickup' || item.kind === 'appointment') return 'not_allowed';
    if (item.forIds.some((id) => id !== person.id)) return 'not_allowed';
    return null;
  },
  canAsk(item) { return this.canEdit(item) && !item.done && !item.pending; },
  canClaim(item) {
    const me = this.me;
    return Boolean(me) && !item.responsibleId && !item.done && !item.pending && !this.takeProblem(me, item);
  },
  canAnswer(item) { return Boolean(item.askTo) && item.askTo === this.me?.id; },
  canCancelAsk(item) { return Boolean(item.askTo) && (item.askBy === this.me?.id || this.me?.access === 'everything'); },
  canUpdatePickup(item) { return item.kind === 'pickup' && Boolean(this.me) && item.responsibleId === this.me.id; },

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
