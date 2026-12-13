// "Can you take this?", "I'll take it", and pickup updates ("On my way",
// "I'm here", "Got them"). Each answer or update is pushed straight away to
// the people it concerns (never to the person who did it).

import { randomUUID } from 'node:crypto';
import { HttpError, send, cleanText } from '../http.js';
import { canAskAbout, canAnswerAsk, canCancelAsk, canClaim, canUpdatePickup, takeProblem } from '../permissions.js';
import { PICKUP_STATUS } from '../../web/js/core/family.js';
import { isValidISODate, occursOn, occurrence } from '../../web/js/core/dates.js';
import { localNow } from '../notify.js';
import { notificationText } from '../notify-text.js';

export function handoffRoutes({ repo, pusher, log, snapshot, visibleItem, familyMember }) {
  /**
   * Tell family members about something that just happened (an ask, an answer,
   * a pickup update). Never tells the person who did it. Sent in the background:
   * a slow push service must not make the "Yes" button slow.
   */
  function notifyMembers(viewer, memberIds, kind, data) {
    if (!pusher.enabled) return;
    const household = repo.getHousehold(viewer.householdId);
    const members = repo.listMembers(household.id);
    const today = localNow(household.timeZone).date;
    const ids = [...new Set(memberIds.filter((id) => id && id !== viewer.id))];
    for (const id of ids) {
      const payload = notificationText(household.language, kind, { ...data, members, today });
      Promise.resolve(pusher.sendToMember(id, payload)).catch((err) => log.error?.(err));
    }
  }

  /** The occurrence date a request is about: required for one day of a repeating item. */
  function occurrenceDate(item, body) {
    if (item.repeat === 'none' || body.every === true) return null;
    if (!isValidISODate(body.date) || !occursOn(item, body.date)) throw new HttpError(400, 'date_required');
    return body.date;
  }

  /**
   * Hand one day of a repeating item to someone: a one-off copy for that day,
   * owned by them, and the series skips that day. Returns the copy's id.
   */
  function takeOverOneDay(item, date, responsibleId) {
    const id = randomUUID();
    repo.addItem({
      ...item, id, date, responsibleId,
      repeat: 'none', repeatUntil: null, skipDates: [], doneDates: [],
      done: false, doneAt: null, doneBy: null, source: 'handoff',
    });
    repo.updateItem(item.id, { ...item, skipDates: [...new Set([...item.skipDates, date])].sort() });
    return id;
  }

  const managersOf = (householdId) => repo.listMembers(householdId).filter((m) => m.isManager).map((m) => m.id);


  // ---------- "can you take this?", "I'll take it", and pickup updates ----------

  function askSomeone({ res, body, viewer, params }) {
    const item = visibleItem(viewer, params.id);
    if (!canAskAbout(viewer, item)) throw new HttpError(403, 'not_allowed');
    if (item.done) throw new HttpError(400, 'already_done');
    const target = familyMember(viewer, String(body.to || ''));
    if (target.id === viewer.id) throw new HttpError(400, 'ask_self');
    if (target.id === item.responsibleId) throw new HttpError(400, 'already_theirs');
    const problem = takeProblem(target, item);
    if (problem) throw new HttpError(403, problem);
    const date = occurrenceDate(item, body);
    const note = cleanText(body.note, 140) || null;
    repo.setAsk(item.id, { to: target.id, by: viewer.id, note, date });
    notifyMembers(viewer, [target.id], 'ask', { item: date ? occurrence(item, date) : item, byId: viewer.id, note, date });
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  function answerAsk({ res, body, viewer, params }) {
    const item = visibleItem(viewer, params.id);
    if (!canAnswerAsk(viewer, item)) throw new HttpError(403, 'not_allowed');
    const { askBy, askDate } = item;
    const shown = askDate ? occurrence(item, askDate) : item;
    let itemId = item.id;
    if (body.accept === true) {
      repo.transaction(() => {
        repo.setAsk(item.id, { to: null });
        const fresh = repo.getItem(item.id);
        if (askDate && fresh.repeat !== 'none') itemId = takeOverOneDay(fresh, askDate, viewer.id);
        else repo.updateItem(fresh.id, { ...fresh, responsibleId: viewer.id });
      });
      notifyMembers(viewer, [askBy], 'askYes', { item: shown, byId: viewer.id, date: askDate });
    } else {
      repo.setAsk(item.id, { to: null });
      notifyMembers(viewer, [askBy], 'askNo', { item: shown, byId: viewer.id, date: askDate });
    }
    send(res, 200, { snapshot: snapshot(viewer), itemId });
  }

  function cancelAsk({ res, viewer, params }) {
    const item = visibleItem(viewer, params.id);
    if (!canCancelAsk(viewer, item)) throw new HttpError(403, 'not_allowed');
    repo.setAsk(item.id, { to: null });
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  function claimItem({ res, body, viewer, params }) {
    const item = visibleItem(viewer, params.id);
    if (!canClaim(viewer, item)) throw new HttpError(403, 'not_allowed');
    if (item.done) throw new HttpError(400, 'already_done');
    const date = occurrenceDate(item, body);
    let itemId = item.id;
    repo.transaction(() => {
      if (item.askTo) repo.setAsk(item.id, { to: null });
      const fresh = repo.getItem(item.id);
      if (date) itemId = takeOverOneDay(fresh, date, viewer.id);
      else repo.updateItem(fresh.id, { ...fresh, responsibleId: viewer.id });
    });
    notifyMembers(viewer, [item.createdBy], 'claimed', { item: date ? occurrence(item, date) : item, byId: viewer.id, date });
    send(res, 200, { snapshot: snapshot(viewer), itemId });
  }

  function pickupStatus({ res, body, viewer, params }) {
    const item = visibleItem(viewer, params.id);
    if (!canUpdatePickup(viewer, item)) throw new HttpError(403, 'not_allowed');
    const status = body.status === null ? null : PICKUP_STATUS.includes(body.status) ? body.status : undefined;
    if (status === undefined) throw new HttpError(400, 'bad_status');
    const date = item.repeat === 'none' ? item.date : occurrenceDate(item, body);
    if (!date) throw new HttpError(400, 'date_required');
    const unchanged = item.pickupStatus === status && item.pickupStatusDate === date;
    repo.transaction(() => {
      repo.setPickupStatus(item.id, { status, date, by: viewer.id });
      if (status === 'done') {
        const fresh = repo.getItem(item.id);
        if (fresh.repeat !== 'none') {
          repo.updateItem(fresh.id, { ...fresh, doneDates: [...new Set([...fresh.doneDates, date])].sort() });
        } else if (!fresh.done) {
          repo.updateItem(fresh.id, { ...fresh, done: true, doneAt: new Date().toISOString(), doneBy: viewer.id });
        }
      }
    });
    if (status && !unchanged) {
      notifyMembers(viewer, [...managersOf(viewer.householdId), item.createdBy], 'pickup', {
        item: item.repeat === 'none' ? item : occurrence(item, date), byId: viewer.id, status, date,
      });
    }
    send(res, 200, { snapshot: snapshot(viewer) });
  }

  return [
    ['POST', '/api/items/:id/ask', askSomeone],
    ['DELETE', '/api/items/:id/ask', cancelAsk],
    ['POST', '/api/items/:id/answer', answerAsk],
    ['POST', '/api/items/:id/claim', claimItem],
    ['POST', '/api/items/:id/pickup', pickupStatus],
  ];
}
