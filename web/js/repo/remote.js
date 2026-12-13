// Server mode: every change goes to the Daymate API (server/app.js).
// The session cookie is sent automatically by the browser.

import { RepoError } from './local.js';
import { sampleFlyerProposals } from '../core/sample.js';

async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`./api${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'X-Daymate': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new RepoError('offline');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new RepoError(data.error || 'server_error', res.status);
  return data;
}

function deviceInfo() {
  let timeZone = 'UTC';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    // keep UTC
  }
  return { timeZone, language: document.documentElement.lang || 'en' };
}

export function createRemoteRepo({ ai, push = false }) {
  return {
    mode: 'server',
    ai,
    push,

    async load() {
      try {
        return (await api('GET', '/me')).snapshot || null;
      } catch (err) {
        if (err.status === 401) return null;
        throw err;
      }
    },

    createHousehold: (body) => api('POST', '/households', { ...deviceInfo(), ...body }),
    createSample: (today) => api('POST', '/households/sample', { today, ...deviceInfo() }),
    join: (code) => api('POST', '/join', { code }),
    async signOut() {
      await api('POST', '/logout', {});
      return null;
    },
    async signOutEverywhere() {
      await api('POST', '/logout/all', {});
      return null;
    },
    updateHousehold: (patch) => api('PATCH', '/household', patch),
    addMember: (body) => api('POST', '/members', body),
    updateMember: (id, patch) => api('PATCH', `/members/${encodeURIComponent(id)}`, patch),
    inviteMember: (id, body = {}) => api('POST', `/members/${encodeURIComponent(id)}/invite`, body),
    removeMember: (id) => api('DELETE', `/members/${encodeURIComponent(id)}`),
    addItem: (body) => api('POST', '/items', body),
    updateItem: (id, patch) => api('PATCH', `/items/${encodeURIComponent(id)}`, patch),
    removeItem: (id, date) => api('DELETE', `/items/${encodeURIComponent(id)}${date ? `?date=${encodeURIComponent(date)}` : ''}`),

    // "Can you take this?", "I'll take it" and pickup updates
    askSomeone: (id, { to, note, date, every }) => api('POST', `/items/${encodeURIComponent(id)}/ask`, { to, note, date, every }),
    cancelAsk: (id) => api('DELETE', `/items/${encodeURIComponent(id)}/ask`),
    answerAsk: (id, accept) => api('POST', `/items/${encodeURIComponent(id)}/answer`, { accept }),
    claim: (id, { date, every } = {}) => api('POST', `/items/${encodeURIComponent(id)}/claim`, { date, every }),
    pickupStatus: (id, { status, date }) => api('POST', `/items/${encodeURIComponent(id)}/pickup`, { status, date }),
    updateMe: (patch) => api('PATCH', '/me', patch),

    // Connected calendars and inboxes
    connectIcs: (body) => api('POST', '/connections/ics', body),
    importCalendarFile: (text, label, filename) => api('POST', '/connections/file', { text, label, filename }),
    syncConnection: (id) => api('POST', `/connections/${encodeURIComponent(id)}/sync`, {}),
    removeConnection: (id) => api('DELETE', `/connections/${encodeURIComponent(id)}`),
    acceptSuggestion: (id, overrides) => api('POST', `/suggestions/${encodeURIComponent(id)}/accept`, { overrides }),
    acceptAllSuggestions: (ids) => api('POST', '/suggestions/accept-all', { ids }),
    dismissSuggestion: (id) => api('POST', `/suggestions/${encodeURIComponent(id)}/dismiss`, {}),

    pushKey: () => api('GET', '/push/key'),
    pushSubscribe: (subscription) => api('POST', '/push/subscribe', { subscription }),
    pushUnsubscribe: (endpoint) => api('POST', '/push/unsubscribe', { endpoint }),
    pushTest: () => api('POST', '/push/test', {}),
    feedToken: (newToken = false) => api('POST', '/me/feed', { newToken }),

    understandText: (text, ctx) =>
      api('POST', '/understand', { text, today: ctx.today, locale: ctx.locale, source: ctx.source }),

    async understandPhoto(dataUrl, ctx) {
      try {
        return await api('POST', '/understand/photo', { image: dataUrl, today: ctx.today, locale: ctx.locale });
      } catch (err) {
        // The server is running but has no AI key: show the sample reading instead.
        if (err.code === 'ai_off') return { proposals: sampleFlyerProposals(ctx.today, ctx.members), engine: 'sample' };
        throw err;
      }
    },

    exportAll: () => api('GET', '/export'),
    deleteAll: () => api('DELETE', '/household'),
  };
}
