// Connected calendars and inboxes, and the suggestions they produce.
// The engine (reading links, Google, files) is server/connections.js; these
// are its routes. Everything here is private to the person who connected it.

import { randomUUID } from 'node:crypto';
import { HttpError, send, cleanText, redirect } from '../http.js';
import { itemWriteProblem } from '../permissions.js';
import { isSecureRequest } from '../auth.js';
import { PROVIDERS } from '../connections.js';
import { sanitizeItem, itemProblems } from '../../web/js/core/family.js';

export function connectionRoutes({ repo, connections, publicOrigin, trustProxy, snapshot }) {
  function ownConnection(viewer, id) {
    const conn = repo.getConnection(id);
    if (!conn || conn.memberId !== viewer.id) throw new HttpError(404, 'not_found');
    return conn;
  }

  const listConnections = ({ res, viewer }) => send(res, 200, { snapshot: snapshot(viewer) });

  async function addIcsConnection({ res, body, viewer }) {
    const result = await connections.addIcs(viewer, {
      url: body.url, label: cleanText(body.label, 60), provider: PROVIDERS.includes(body.provider) ? body.provider : 'other',
    });
    send(res, 201, { snapshot: snapshot(viewer), connectionId: result.connection.id, added: result.added, count: result.count ?? 0 });
  }

  function importCalendarFile({ res, body, viewer }) {
    const result = connections.importFile(viewer, { text: String(body.text || ''), label: cleanText(body.label, 60), filename: cleanText(body.filename, 60) });
    send(res, 201, { snapshot: snapshot(viewer), connectionId: result.connection.id, added: result.added, count: result.count });
  }

  async function syncConnection({ res, viewer, params }) {
    const conn = ownConnection(viewer, params.id);
    const result = await connections.sync(conn, { notify: false });
    send(res, 200, { snapshot: snapshot(viewer), added: result.added, error: result.error || null });
  }

  function removeConnection({ res, viewer, params }) {
    ownConnection(viewer, params.id);
    repo.removeConnection(params.id);
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  function callbackUrl(req) {
    const origin = publicOrigin || `${isSecureRequest(req, trustProxy) ? 'https' : 'http'}://${req.headers.host}`;
    return `${origin.replace(/\/$/, '')}/api/connect/google/callback`;
  }

  /** "Connect Google": a normal link the person taps; the browser goes to Google's own permission screen. */
  function googleStart({ req, res, viewer, url }) {
    try {
      redirect(res, connections.googleStart(viewer, url.searchParams.get('kind'), callbackUrl(req)));
    } catch (err) {
      redirect(res, `/#/connect?error=${encodeURIComponent(err.code || 'google_failed')}`);
    }
  }

  async function googleCallback({ res, url }) {
    if (url.searchParams.get('error')) return redirect(res, '/#/connect?error=google_denied');
    try {
      const result = await connections.googleFinish({ code: url.searchParams.get('code'), state: url.searchParams.get('state') });
      redirect(res, `/#/connect?connected=${encodeURIComponent(result.kind)}&found=${result.added || 0}`);
    } catch (err) {
      redirect(res, `/#/connect?error=${encodeURIComponent(err.code || 'google_failed')}`);
    }
  }

  function ownSuggestion(viewer, id) {
    const sg = repo.getSuggestion(id);
    if (!sg || sg.memberId !== viewer.id || sg.status !== 'new') throw new HttpError(404, 'not_found');
    return sg;
  }

  /** Add a suggestion to the family plan, optionally with the person's changes. */
  function addFromSuggestion(viewer, sg, overrides = {}) {
    const memberIds = repo.listMembers(viewer.householdId).map((m) => m.id);
    const item = sanitizeItem({ ...sg.proposal, ...(overrides && typeof overrides === 'object' ? overrides : {}) }, memberIds);
    const problems = itemProblems(item);
    if (problems.length) throw new HttpError(400, 'invalid_item', problems.join(','));
    const writeProblem = itemWriteProblem(viewer, item);
    if (writeProblem) throw new HttpError(403, writeProblem);
    const id = randomUUID();
    repo.addItem({ ...item, id, householdId: viewer.householdId, createdBy: viewer.id, source: sg.proposal.source === 'email' ? 'email' : 'calendar' });
    repo.decideSuggestion(sg.id, 'added', id);
    return id;
  }

  function acceptSuggestion({ res, body, viewer, params }) {
    const sg = ownSuggestion(viewer, params.id);
    const itemId = addFromSuggestion(viewer, sg, body.overrides);
    send(res, 200, { snapshot: snapshot(viewer), itemId });
  }

  function acceptAllSuggestions({ res, body, viewer }) {
    const ids = Array.isArray(body.ids) ? body.ids.slice(0, 200) : repo.listSuggestions(viewer.id).map((x) => x.id);
    let added = 0;
    repo.transaction(() => {
      for (const id of ids) {
        const sg = repo.getSuggestion(String(id));
        if (!sg || sg.memberId !== viewer.id || sg.status !== 'new') continue;
        try {
          addFromSuggestion(viewer, sg);
          added++;
        } catch {
          // one that can't be added (no title, not allowed) stays for the person to fix
        }
      }
    });
    send(res, 200, { snapshot: snapshot(viewer), added });
  }

  function dismissSuggestion({ res, viewer, params }) {
    const sg = ownSuggestion(viewer, params.id);
    repo.decideSuggestion(sg.id, 'dismissed');
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  return [
    ['GET', '/api/connections', listConnections],
    ['POST', '/api/connections/ics', addIcsConnection],
    ['POST', '/api/connections/file', importCalendarFile, { limit: 3_500_000 }],
    ['POST', '/api/connections/:id/sync', syncConnection],
    ['DELETE', '/api/connections/:id', removeConnection],
    ['GET', '/api/connect/google/start', googleStart],
    ['GET', '/api/connect/google/callback', googleCallback, { open: true }],
    ['POST', '/api/suggestions/accept-all', acceptAllSuggestions],
    ['POST', '/api/suggestions/:id/accept', acceptSuggestion],
    ['POST', '/api/suggestions/:id/dismiss', dismissSuggestion],
  ];
}
