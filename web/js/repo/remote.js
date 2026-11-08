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
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new RepoError('offline');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new RepoError(data.error || 'server_error', res.status);
  return data;
}

export function createRemoteRepo({ ai }) {
  return {
    mode: 'server',
    ai,

    async load() {
      try {
        return (await api('GET', '/me')).snapshot;
      } catch (err) {
        if (err.status === 401) return null;
        throw err;
      }
    },

    createHousehold: (body) => api('POST', '/households', body),
    createSample: (today) => api('POST', '/households/sample', { today }),
    join: (code) => api('POST', '/join', { code }),
    async signOut() {
      await api('POST', '/logout', {});
      return null;
    },
    updateHousehold: (patch) => api('PATCH', '/household', patch),
    addMember: (body) => api('POST', '/members', body),
    updateMember: (id, patch) => api('PATCH', `/members/${encodeURIComponent(id)}`, patch),
    inviteMember: (id, body = {}) => api('POST', `/members/${encodeURIComponent(id)}/invite`, body),
    removeMember: (id) => api('DELETE', `/members/${encodeURIComponent(id)}`),
    addItem: (body) => api('POST', '/items', body),
    updateItem: (id, patch) => api('PATCH', `/items/${encodeURIComponent(id)}`, patch),
    removeItem: (id) => api('DELETE', `/items/${encodeURIComponent(id)}`),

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
