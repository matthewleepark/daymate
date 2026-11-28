// Shared pieces for showing and editing family items.

import { store } from '../store.js';
import { t, fmtDate, fmtTime, relativeDay, capitalize } from '../i18n.js';
import { icon, KIND_ICONS } from './icons.js';
import { esc, avatar, personChip, peopleChips, kindBadge, timeText } from './html.js';
import { sheet, toast } from './overlay.js';
import { attempt, refresh, today } from '../app.js';
import { KINDS, REMIND, REPEAT, TIME_LABELS, TODO_KINDS, itemProblems, telHref } from '../core/family.js';
import { daysBetween, occurrence, addDays } from '../core/dates.js';
import { askFor } from '../core/attention.js';

/** "Every Tuesday", "Every day", "Weekdays (Mon–Fri) until Dec 20". */
export function repeatText(item) {
  const repeat = item.repeat || 'none';
  if (repeat === 'none') return '';
  const start = item.seriesDate || item.date;
  let text = repeat === 'weekly' && start
    ? t('repeat.weeklyOn', { day: fmtDate(start, 'weekday') })
    : t(`repeat.${repeat}`);
  if (item.repeatUntil) text += ` ${t('repeat.until', { date: fmtDate(item.repeatUntil, 'short') })}`;
  return text;
}

/** The copy of a repeating item for one day (or the item itself). */
export function itemOn(id, date) {
  const item = store.item(id);
  if (!item) return null;
  return date && (item.repeat || 'none') !== 'none' ? occurrence(item, date) : item;
}

/** "Friday, November 20 · 3:00 PM" (plus "Today"/"Tomorrow" when close). */
export function fullWhen(item) {
  const parts = [];
  if (item.date) {
    const diff = daysBetween(today(), item.date);
    const date = capitalize(fmtDate(item.date, 'long'));
    parts.push(diff === 0 || diff === 1 ? `${relativeDay(item.date, today())}, ${date}` : date);
  }
  const time = timeText(item);
  if (time) parts.push(time);
  const repeat = repeatText(item);
  if (repeat) parts.push(repeat);
  return parts.join(' · ');
}

/** One row of a detail list (icon, label, value, optional "please check" hint). */
function row(iconName, label, value, { check = false, hint = '' } = {}) {
  return `<li class="row${check ? ' is-check' : ''}">
    <span class="row-icon">${icon(iconName)}</span>
    <div class="row-text"><span class="row-label">${esc(label)}</span><span class="row-value">${value}</span></div>
    ${check ? `<p class="hint"><span class="tag tag-soft">${icon('alert')}${esc(t('confirm.check'))}</span>${hint ? `<span>${esc(hint)}</span>` : ''}</p>` : ''}
  </li>`;
}

const muted = (key) => `<span class="muted">${esc(t(key))}</span>`;

/** The detail rows used by the confirm card and the item sheet. */
export function detailRows(item, { guessed = [], heard = {}, showRemind = false } = {}) {
  const hints = [];
  if (guessed.includes('date') && heard.date) hints.push(t('confirm.youSaid', { text: heard.date }));
  if (guessed.includes('time')) hints.push(t('confirm.guessTime'));
  const hasWhen = item.date || item.time || item.timeLabel;
  let when = hasWhen ? esc(fullWhen(item)) : muted('value.noDate');
  if (item.date && !item.time && !item.timeLabel && ['appointment', 'event', 'pickup'].includes(item.kind)) {
    when += ` · ${muted('value.noTime')}`;
  }
  const flagged = (field) => ({ check: guessed.includes(field) });

  const rows = [
    row('calendar', t('field.when'), when, { check: guessed.includes('date') || guessed.includes('time'), hint: hints.join(' ') }),
    row('map-pin', t('field.where'), item.location ? esc(item.location) : muted('value.notGiven'), flagged('location')),
    row('users', t('field.for'), peopleChips(item.forIds) || muted('value.notGiven'), flagged('for')),
    row('user-check', t('field.responsible'),
      item.responsibleId ? personChip(store.member(item.responsibleId)) : muted('value.nobody'), flagged('responsible')),
  ];
  if (showRemind && item.remind && item.remind !== 'none') rows.push(row('bell', t('field.remind'), esc(t(`remind.${item.remind}`))));
  if (item.notes) rows.push(row('edit', t('field.notes'), esc(item.notes)));
  return `<ul class="rows">${rows.join('')}</ul>`;
}

/** A row in the Today timeline. */
export function timelineRow(item, { past = false, next = false, now = false } = {}) {
  const main = item.time ? fmtTime(item.time) : item.timeLabel ? t(`timeLabel.${item.timeLabel}`) : t('time.anytime');
  const sub = item.time && item.endTime ? `– ${fmtTime(item.endTime)}` : '';
  const driver = item.kind === 'pickup' && item.responsibleId ? store.member(item.responsibleId) : null;
  return `<li class="tl-row${past ? ' is-past' : ''}${next ? ' is-next' : ''}${now ? ' is-now' : ''}">
    <div class="tl-time">${esc(main)}${sub ? `<small>${esc(sub)}</small>` : ''}</div>
    <button class="tl-card" type="button" data-action="open-item" data-id="${esc(item.id)}" data-date="${esc(item.occurrenceDate || '')}">
      ${kindBadge(item.kind)}
      <span class="tl-body">
        <span class="tl-title">${esc(item.title)}${now ? ` <span class="tag tag-now">${esc(t('today.now'))}</span>` : ''}${next ? ` <span class="tag">${esc(t('today.next'))}</span>` : ''}${past || pickupState(item) === 'done' ? ` <span class="tag tag-done">${icon('check')}${esc(t(pickupState(item) === 'done' ? 'pickup.tag.done' : 'today.past'))}</span>` : ''} ${statusTags(item)}</span>
        <span class="tl-meta">
          ${peopleChips(item.forIds)}
          ${driver ? `<span class="where">${icon('car')}${esc(driver.name)}</span>` : item.kind === 'pickup' && !item.done ? `<span class="where is-unowned">${icon('car')}${esc(t('value.nobody'))}</span>` : ''}
          ${item.location ? `<span class="where">${icon('map-pin')}${esc(item.location)}</span>` : ''}
        </span>
      </span>
    </button>
  </li>`;
}

/** A checklist row (Don't forget, Reminders). */
export function todoRow(item, { showDay = true } = {}) {
  const meta = [];
  if (item.done) {
    const by = store.member(item.doneBy);
    if (by) meta.push(`<span>${esc(t('reminders.doneBy', { name: by.name }))}</span>`);
  } else if (showDay && item.date) {
    const diff = daysBetween(today(), item.date);
    const day = relativeDay(item.date, today());
    meta.push(diff < 0
      ? `<span class="tag tag-late">${esc(t('today.from', { day }))}</span>`
      : `<span>${esc(day)}</span>`);
  }
  if (!item.done && item.timeLabel) meta.push(`<span>${esc(t(`timeLabel.${item.timeLabel}`))}</span>`);
  if (!item.done && item.time) meta.push(`<span>${esc(fmtTime(item.time))}</span>`);
  if (item.responsibleId) meta.push(personChip(store.member(item.responsibleId)));
  else if (item.forIds.length) meta.push(peopleChips(item.forIds));
  if (!item.done && item.remind && item.remind !== 'none') meta.push(icon('bell', { label: t(`remind.${item.remind}`) }));
  if ((item.repeat || 'none') !== 'none') meta.push(icon('refresh', { label: repeatText(item) }));
  const tags = statusTags(item);
  if (tags) meta.push(tags);

  const label = t(item.done ? 'reminders.markNotDone' : 'reminders.markDone', { title: item.title });
  const canTick = store.canMarkDone(item);
  // Swipe right to finish, left for tomorrow (ui/swipe.js). The buttons do the same for everyone else.
  const canSnooze = !item.done && !item.pending && store.canEdit(item) && (item.repeat || 'none') === 'none';
  const swipe = canTick && !item.done ? ` data-swipe data-id="${esc(item.id)}" data-date="${esc(item.occurrenceDate || '')}"${canSnooze ? ' data-snooze' : ''}` : '';
  return `<li class="todo-row${item.done ? ' is-done' : ''}"${swipe}>
    ${swipe ? `<span class="swipe-bg swipe-done" aria-hidden="true">${icon('check')}<span>${esc(t('swipe.done'))}</span></span>
    ${canSnooze ? `<span class="swipe-bg swipe-snooze" aria-hidden="true"><span>${esc(t('swipe.tomorrow'))}</span>${icon('alarm')}</span>` : ''}` : ''}
    <div class="todo-slide">
      <button class="check-btn" type="button" data-action="toggle-done" data-id="${esc(item.id)}" data-date="${esc(item.occurrenceDate || '')}" aria-pressed="${item.done}" aria-label="${esc(label)}"${canTick ? '' : ' disabled'}>
        <span class="ring">${icon('check')}</span>
      </button>
      <button class="todo-main" type="button" data-action="open-item" data-id="${esc(item.id)}" data-date="${esc(item.occurrenceDate || '')}">
        <span class="todo-title">${esc(item.title)}</span>
        ${meta.length ? `<span class="todo-meta">${meta.join('')}</span>` : ''}
      </button>
    </div>
  </li>`;
}

/** Tick or untick, with instant feedback and an Undo. */
export async function toggleDone(id, button, date = null) {
  const item = itemOn(id, date);
  if (!item) return;
  const done = !item.done;
  const patch = date && (item.repeat || 'none') !== 'none' ? { done, date } : { done };
  if (button) {
    button.setAttribute('aria-pressed', String(done));
    button.classList.add('pop');
  }
  const ok = await attempt(() => store.apply(store.repo.updateItem(id, patch)));
  setTimeout(() => {
    refresh();
    if (sheet.isOpen && sheet.itemId === id) openItemSheet(id, date);
  }, done ? 350 : 0);
  if (ok && done) {
    toast(t('item.doneToast'), {
      action: t('item.undo'),
      onAction: () => attempt(async () => {
        await store.apply(store.repo.updateItem(id, { ...patch, done: false }));
        refresh();
      }),
    });
  }
}

// ---------- helpers for handoffs, pickups and contacts ----------

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** A maps link that opens the phone's own maps app. */
export function mapsHref(place) {
  const q = encodeURIComponent(place);
  return isIOS() ? `https://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`;
}

/** Who to call about an item: the person doing it, the person who planned it, then the parents. */
export function contactsFor(item) {
  const me = store.me?.id;
  const ids = [item.responsibleId, item.askBy, item.createdBy, ...store.members.filter((m) => m.isManager).map((m) => m.id)];
  const seen = new Set();
  const out = [];
  for (const id of ids) {
    if (!id || id === me || seen.has(id)) continue;
    seen.add(id);
    const m = store.member(id);
    if (m?.phone) out.push(m);
  }
  return out.slice(0, 2);
}

/** The pickup status for this occurrence ('onway' | 'here' | 'done'), or null. */
export function pickupState(item) {
  if (item.kind !== 'pickup' || !item.pickupStatus) return null;
  const day = item.occurrenceDate || item.date;
  if (item.pickupStatusDate && item.pickupStatusDate !== day) return null;
  if (item.done) return 'done';
  return item.pickupStatus;
}

/** Small tags for a row: waiting for an answer, pickup progress, not synced yet. */
export function statusTags(item) {
  const tags = [];
  const ask = askFor(item);
  if (ask) {
    const to = store.member(ask.to);
    tags.push(ask.to === store.me?.id
      ? `<span class="tag tag-ask">${icon('hand')}${esc(t('ask.forYou'))}</span>`
      : `<span class="tag tag-soft">${icon('handoff')}${esc(t('ask.waitingShort', { name: to?.name || '' }))}</span>`);
  }
  const state = pickupState(item);
  if (state && state !== 'done') {
    const at = item.pickupStatusAt ? fmtTime(new Date(item.pickupStatusAt).toTimeString().slice(0, 5)) : '';
    tags.push(`<span class="tag tag-${state}">${icon(state === 'here' ? 'map-pin' : 'navigation')}${esc(t(`pickup.tag.${state}`, { time: at }))}</span>`);
  }
  if (item.pending) tags.push(`<span class="tag tag-pending">${icon('cloud')}${esc(t('sync.pendingTag'))}</span>`);
  return tags.join('');
}

function contactButtons(item) {
  const people = contactsFor(item);
  const buttons = people.map((m) => `<a class="btn btn-secondary contact-btn" href="${esc(telHref(m.phone))}">${icon('phone')}<span>${esc(t('contact.call', { name: m.name }))}</span></a>`);
  if (people[0]) buttons.push(`<a class="btn btn-ghost contact-btn" href="sms:${esc(people[0].phone.replace(/[^\d+]/g, ''))}">${icon('message')}<span>${esc(t('contact.text', { name: people[0].name }))}</span></a>`);
  if (item.location && ['pickup', 'appointment', 'event'].includes(item.kind)) {
    buttons.unshift(`<a class="btn btn-secondary contact-btn" href="${esc(mapsHref(item.location))}" target="_blank" rel="noopener">${icon('navigation')}<span>${esc(t('contact.directions'))}</span></a>`);
  }
  return buttons.length ? `<div class="contact-row">${buttons.join('')}</div>` : '';
}

/** "On my way" → "I'm here" → "Got them": three big steps for the person doing a pickup. */
export function pickupStepper(item) {
  const state = pickupState(item);
  const order = ['onway', 'here', 'done'];
  const at = order.indexOf(state);
  const steps = order.map((s, i) => {
    const reached = i <= at;
    const next = i === at + 1;
    return `<li><button class="step-btn${reached ? ' is-reached' : ''}${next ? ' is-next' : ''}" type="button"
      data-action="pickup-status" data-id="${esc(item.id)}" data-date="${esc(item.occurrenceDate || item.date || '')}" data-status="${s}"
      aria-pressed="${reached}"${reached ? ' disabled' : ''}>
      <span class="step-dot">${icon(reached ? 'check' : s === 'onway' ? 'navigation' : s === 'here' ? 'map-pin' : 'users')}</span>
      <span>${esc(t(`pickup.step.${s}`))}</span>
    </button></li>`;
  }).join('');
  return `<ol class="stepper" aria-label="${esc(t('pickup.stepsLabel'))}">${steps}</ol>`;
}

function askBanner(item) {
  const ask = askFor(item);
  if (!ask) return '';
  const by = store.member(ask.by);
  const to = store.member(ask.to);
  if (store.canAnswer(item)) {
    return `<div class="ask-banner is-for-me">
      <p class="ask-line">${avatar(by, 'sm')}<span><strong>${esc(t('ask.asks', { name: by?.name || '' }))}</strong>${ask.note ? `<span class="ask-note">“${esc(ask.note)}”</span>` : ''}</span></p>
      <div class="ask-actions">
        <button class="btn btn-primary btn-lg" type="button" data-action="ask-yes" data-id="${esc(item.id)}">${icon('check')}<span>${esc(t('ask.yes'))}</span></button>
        <button class="btn btn-secondary btn-lg" type="button" data-action="ask-no" data-id="${esc(item.id)}">${esc(t('ask.no'))}</button>
      </div>
    </div>`;
  }
  return `<div class="ask-banner">
    <p class="ask-line">${avatar(to, 'sm')}<span><strong>${esc(t('ask.waiting', { name: to?.name || '' }))}</strong>${ask.note ? `<span class="ask-note">“${esc(ask.note)}”</span>` : ''}</span></p>
    ${store.canCancelAsk(item) ? `<button class="btn btn-ghost btn-sm" type="button" data-action="ask-cancel">${esc(t('ask.cancel'))}</button>` : ''}
  </div>`;
}

// ---------- the item sheet ----------

function itemView(item) {
  const canEdit = store.canEdit(item);
  const canTick = store.canMarkDone(item) && !['event', 'appointment'].includes(item.kind);
  const doneBy = item.done ? store.member(item.doneBy) : null;
  const repeating = (item.repeat || 'none') !== 'none' && item.occurrenceDate;
  const isTodo = TODO_KINDS.includes(item.kind);
  const day = item.occurrenceDate ? fmtDate(item.occurrenceDate, 'weekday') : '';
  const showStepper = store.canUpdatePickup(item) && !item.done && item.date && daysBetween(today(), item.date) === 0;
  const claim = store.canClaim(item) && !askFor(item);
  return `
    <div class="confirm-kind">${kindBadge(item.kind, 'lg')}<span class="kind-label">${esc(t(`kind.${item.kind}`))}</span>
      ${item.done ? `<span class="tag tag-done">${icon('check')}${esc(doneBy ? t('item.doneBy', { name: doneBy.name }) : t('today.past'))}</span>` : ''}
      ${statusTags(item)}
    </div>
    <h2 id="sheet-title" class="sheet-title" style="margin-top:.8rem">${esc(item.title)}</h2>
    ${askBanner(item)}
    ${showStepper ? `<div class="pickup-panel"><p class="pickup-panel-title">${icon('car')}<span>${esc(t('pickup.letThemKnow'))}</span></p>${pickupStepper(item)}</div>` : ''}
    ${detailRows(item, { showRemind: true })}
    <div class="sheet-actions">
      ${claim ? (repeating
        ? `<p class="claim-label">${icon('hand', { size: 20 })}<span>${esc(t('claim.prompt'))}</span></p>
           <div class="sheet-actions-row">
             <button class="btn btn-primary btn-lg" type="button" data-action="claim">${esc(t('claim.oneDay', { day }))}</button>
             <button class="btn btn-secondary btn-lg" type="button" data-action="claim-every">${esc(t('claim.every'))}</button>
           </div>`
        : `<button class="btn btn-primary btn-lg btn-block" type="button" data-action="claim">${icon('hand')}<span>${esc(t('claim.button'))}</span></button>`) : ''}
    </div>
    ${contactButtons(item)}
    <div class="sheet-actions">
      ${canTick ? `<button class="btn ${item.done || claim ? 'btn-secondary' : 'btn-primary'} btn-lg btn-block" type="button" data-action="item-done">${icon(item.done ? 'refresh' : 'check')}<span>${esc(t(item.done ? 'item.markNotDone' : 'item.markDone'))}</span></button>` : ''}
      ${store.canAsk(item) && !askFor(item) ? `<button class="btn btn-soft btn-lg btn-block" type="button" data-action="ask-open">${icon('handoff')}<span>${esc(t('ask.button'))}</span></button>` : ''}
      ${isTodo && canEdit && !item.done && !repeating && !item.pending ? `<button class="btn btn-ghost btn-block" type="button" data-action="snooze">${icon('alarm')}<span>${esc(t('snooze.button'))}</span></button>` : ''}
      ${canEdit && !item.pending ? `<div class="sheet-actions-row">
        <button class="btn btn-secondary" type="button" data-action="item-edit">${icon('edit')}<span>${esc(t('item.change'))}</span></button>
        <button class="btn btn-ghost-danger" type="button" data-action="item-delete">${icon('trash')}<span>${esc(t('item.delete'))}</span></button>
      </div>` : ''}
      ${item.pending ? `<p class="help">${icon('cloud', { size: 18, cls: 'inline' })}${esc(t('sync.pendingHelp'))}</p>` : ''}
    </div>`;
}

/** "Can you take this?": pick a person, add a short note, send. */
function askView(item) {
  const me = store.me;
  const repeating = (item.repeat || 'none') !== 'none' && item.occurrenceDate;
  const people = store.members.filter((m) => m.id !== me?.id && m.id !== item.responsibleId);
  const chips = people.map((m) => {
    const blocked = Boolean(store.takeProblem(m, item));
    return `<label class="chip${blocked ? ' is-blocked' : ''}"><input type="radio" name="to" value="${esc(m.id)}"${blocked ? ' disabled' : ''}><span>${avatar(m, 'xs')}${esc(m.name)}</span></label>`;
  }).join('');
  return `
    <h2 id="sheet-title" class="sheet-title">${esc(t('ask.title'))}</h2>
    <p class="sheet-sub">${esc(item.title)} · ${esc(fullWhen(item))}</p>
    <form data-submit="ask-send" novalidate>
      <fieldset class="field"><legend class="label">${esc(t('ask.who'))}</legend><div class="chips">${chips || `<span class="muted">${esc(t('ask.nobodyToAsk'))}</span>`}</div></fieldset>
      ${repeating ? `<fieldset class="field"><legend class="label">${esc(t('ask.which'))}</legend><div class="chips">
        <label class="chip"><input type="radio" name="every" value="0" checked><span>${esc(t('ask.oneDay', { day: fmtDate(item.occurrenceDate, 'medium') }))}</span></label>
        <label class="chip"><input type="radio" name="every" value="1"><span>${esc(t('ask.every'))}</span></label>
      </div></fieldset>` : ''}
      <div class="field">
        <label class="label" for="ask-note">${esc(t('ask.note'))} <span class="muted">(${esc(t('optional'))})</span></label>
        <input class="input" id="ask-note" name="note" maxlength="140" placeholder="${esc(t('ask.notePlaceholder'))}" autocomplete="off">
      </div>
      <p class="form-error" role="alert"></p>
      <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('send')}<span>${esc(t('ask.send'))}</span></button>
      <button class="btn btn-ghost btn-block" type="button" data-action="item-back" style="margin-top:.5rem">${esc(t('cancel'))}</button>
    </form>`;
}

function deleteSeriesView(item) {
  return `
    <h2 id="sheet-title" class="sheet-title">${esc(t('item.deleteSeries', { title: item.title }))}</h2>
    <div class="sheet-actions">
      <button class="btn btn-danger btn-lg btn-block" type="button" data-action="item-delete-one">${icon('trash')}<span>${esc(t('item.deleteOne'))}</span></button>
      <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="item-delete-yes">${icon('trash')}<span>${esc(t('item.deleteAll'))}</span></button>
      <button class="btn btn-ghost btn-block" type="button" data-action="item-back">${esc(t('item.keep'))}</button>
    </div>`;
}

function deleteView(item) {
  return `
    <h2 id="sheet-title" class="sheet-title">${esc(t('item.deleteConfirm', { title: item.title }))}</h2>
    <div class="sheet-actions">
      <button class="btn btn-danger btn-lg btn-block" type="button" data-action="item-delete-yes">${icon('trash')}<span>${esc(t('item.deleteYes'))}</span></button>
      <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="item-back">${esc(t('item.keep'))}</button>
    </div>`;
}

// ---------- actions shared by the sheet, Today and swipes ----------

/** Say yes or no to "can you take this?". */
export async function answerAsk(id, accept) {
  const item = store.item(id);
  const by = store.member(item?.askBy);
  const res = await attempt(() => store.apply(store.repo.answerAsk(id, accept)));
  if (!res) return null;
  refresh();
  toast(accept ? t('ask.yesToast') : t('ask.noToast', { name: by?.name || '' }));
  return res;
}

/** "I'll take it" for one day of a repeating item (date) or the whole thing. */
export async function claimItem(id, { date = null, every = false } = {}) {
  const res = await attempt(() => store.apply(store.repo.claim(id, { date, every })));
  if (!res) return null;
  refresh();
  toast(t('claim.toast'));
  return res;
}

export async function setPickupStatus(id, date, status) {
  const res = await attempt(() => store.apply(store.repo.pickupStatus(id, { status, date })));
  if (!res) return null;
  refresh();
  toast(res.queued ? t('sync.savedForLater') : t(`pickup.toast.${status}`));
  return res;
}

/** Move a to-do or reminder to tomorrow. */
export async function snoozeItem(id) {
  const item = store.item(id);
  if (!item) return null;
  const tomorrow = addDays(today(), 1);
  const before = item.date;
  // Sending kind too makes this a real edit (a lone date would be read as "tick one day").
  const res = await attempt(() => store.apply(store.repo.updateItem(id, { date: tomorrow, kind: item.kind })));
  if (!res) return null;
  refresh();
  toast(t('snooze.toast'), {
    action: t('item.undo'),
    onAction: () => attempt(async () => {
      await store.apply(store.repo.updateItem(id, { date: before, kind: item.kind }));
      refresh();
    }),
  });
  return res;
}

export function openItemSheet(id, date = null) {
  const item = itemOn(id, date);
  if (!item) return;
  const repeating = (item.repeat || 'none') !== 'none';
  const show = () => {
    const current = itemOn(id, date);
    if (!current) return sheet.close();
    sheet.update(itemView(current));
  };
  // After a handoff the item may have become a new one-off copy: follow it.
  const follow = (res) => {
    if (res?.itemId && res.itemId !== id) {
      sheet.close();
      return;
    }
    show();
  };
  const actions = {
    'item-done': async () => {
      const current = itemOn(id, date);
      const patch = repeating && date ? { done: !current.done, date } : { done: !current.done };
      await attempt(() => store.apply(store.repo.updateItem(id, patch)));
      refresh();
      show();
    },
    'item-edit': () => sheet.update(`<h2 id="sheet-title" class="sheet-title">${esc(t('form.title'))}</h2>${itemFormHTML(store.item(id))}`),
    'cancel-edit': show,
    'save-form': async (form) => {
      const fields = readItemForm(form);
      const problem = formProblem(fields);
      if (problem) return showFormError(form, problem);
      const ok = await attempt(() => store.apply(store.repo.updateItem(id, fields)));
      if (!ok) return;
      refresh();
      show();
      toast(t('item.saved'));
    },
    'item-delete': () => sheet.update(repeating && date ? deleteSeriesView(store.item(id)) : deleteView(store.item(id))),
    'item-back': show,
    'item-delete-one': async () => {
      const ok = await attempt(() => store.apply(store.repo.removeItem(id, date)));
      if (!ok) return;
      sheet.close();
      refresh();
      toast(t('item.deleted'));
    },
    'item-delete-yes': async () => {
      const ok = await attempt(() => store.apply(store.repo.removeItem(id)));
      if (!ok) return;
      sheet.close();
      refresh();
      toast(t('item.deleted'));
    },
    claim: async () => follow(await claimItem(id, { date: repeating ? date : null })),
    'claim-every': async () => follow(await claimItem(id, { every: true })),
    'ask-open': () => sheet.update(askView(itemOn(id, date))),
    'ask-send': async (form) => {
      const fd = new FormData(form);
      const to = String(fd.get('to') || '');
      if (!to) return showFormError(form, t('ask.pickSomeone'));
      const every = String(fd.get('every') || '0') === '1';
      const note = String(fd.get('note') || '').trim();
      const ok = await attempt(() => store.apply(store.repo.askSomeone(id, { to, note, date: repeating && !every ? date : null, every })));
      if (!ok) return;
      refresh();
      show();
      toast(t('ask.sentToast', { name: store.member(to)?.name || '' }));
    },
    'ask-cancel': async () => {
      const ok = await attempt(() => store.apply(store.repo.cancelAsk(id)));
      if (!ok) return;
      refresh();
      show();
    },
    'ask-yes': async () => follow(await answerAsk(id, true)),
    'ask-no': async () => {
      await answerAsk(id, false);
      if (store.item(id)) show();
      else sheet.close();
    },
    snooze: async () => {
      const ok = await snoozeItem(id);
      if (ok) sheet.close();
    },
    'pickup-status': async (el) => {
      await setPickupStatus(id, el.dataset.date || date, el.dataset.status);
      show();
    },
  };
  sheet.open({ html: itemView(item), actions, onClose: () => { sheet.itemId = null; } });
  sheet.itemId = id;
}

// ---------- the item form ----------

export function itemFormHTML(d, { submitLabel = t('form.save') } = {}) {
  const members = store.members;
  const radio = (name, value, checked, content) =>
    `<label class="chip"><input type="radio" name="${name}" value="${esc(value)}"${checked ? ' checked' : ''}><span>${content}</span></label>`;
  const kinds = KINDS.map((k) => radio('kind', k, d.kind === k, `${icon(KIND_ICONS[k], { size: 20 })}${esc(t(`kind.${k}`))}`)).join('');
  const forChips = members.map((m) =>
    `<label class="chip"><input type="checkbox" name="forIds" value="${esc(m.id)}"${d.forIds.includes(m.id) ? ' checked' : ''}><span>${avatar(m, 'xs')}${esc(m.name)}</span></label>`).join('');
  const responsible = [radio('responsibleId', '', !d.responsibleId, esc(t('value.nobody'))),
    ...members.map((m) => radio('responsibleId', m.id, d.responsibleId === m.id, `${avatar(m, 'xs')}${esc(m.name)}`))].join('');
  const moreOpen = d.endTime || d.timeLabel || d.notes || (d.remind && d.remind !== 'none') || (d.repeat && d.repeat !== 'none');

  return `
  <form class="item-form" data-submit="save-form" novalidate>
    <div class="field">
      <label class="label" for="f-title">${esc(t('field.what'))}</label>
      <input class="input" id="f-title" name="title" value="${esc(d.title)}" placeholder="${esc(t('form.titlePlaceholder'))}" autocomplete="off" maxlength="120">
    </div>
    <fieldset class="field"><legend class="label">${esc(t('field.kind'))}</legend><div class="chips">${kinds}</div></fieldset>
    <div class="field-row">
      <div class="field"><label class="label" for="f-date">${esc(t('field.date'))}</label><input class="input" type="date" id="f-date" name="date" value="${esc(d.date || '')}"></div>
      <div class="field"><label class="label" for="f-time">${esc(t('field.time'))}</label><input class="input" type="time" id="f-time" name="time" value="${esc(d.time || '')}"></div>
    </div>
    <div class="field">
      <label class="label" for="f-where">${esc(t('field.where'))} <span class="muted">(${esc(t('optional'))})</span></label>
      <input class="input" id="f-where" name="location" value="${esc(d.location || '')}" placeholder="${esc(t('form.wherePlaceholder'))}" maxlength="120">
    </div>
    <fieldset class="field"><legend class="label">${esc(t('field.for'))}</legend><div class="chips">${forChips}</div></fieldset>
    <fieldset class="field"><legend class="label">${esc(t('field.responsible'))}</legend><div class="chips">${responsible}</div></fieldset>
    <details${moreOpen ? ' open' : ''}>
      <summary>${esc(t('field.more'))}${icon('chevron-down', { size: 20 })}</summary>
      <div>
        <div class="field-row">
          <div class="field"><label class="label" for="f-end">${esc(t('field.endTime'))}</label><input class="input" type="time" id="f-end" name="endTime" value="${esc(d.endTime || '')}"></div>
          <div class="field"><label class="label" for="f-label">${esc(t('field.timeLabel'))}</label>
            <select class="select" id="f-label" name="timeLabel"><option value="">${esc(t('value.none'))}</option>
              ${TIME_LABELS.map((l) => `<option value="${l}"${d.timeLabel === l ? ' selected' : ''}>${esc(t(`timeLabel.${l}`))}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field-row">
          <div class="field"><label class="label" for="f-repeat">${esc(t('field.repeat'))}</label>
            <select class="select" id="f-repeat" name="repeat">
              ${REPEAT.map((r) => `<option value="${r}"${(d.repeat || 'none') === r ? ' selected' : ''}>${esc(t(`repeat.${r}`))}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label class="label" for="f-until">${t('field.repeatUntil')}</label><input class="input" type="date" id="f-until" name="repeatUntil" value="${esc(d.repeatUntil || '')}"></div>
        </div>
        <div class="field"><label class="label" for="f-remind">${esc(t('field.remind'))}</label>
          <select class="select" id="f-remind" name="remind">
            ${REMIND.map((r) => `<option value="${r}"${(d.remind || 'none') === r ? ' selected' : ''}>${esc(t(`remind.${r}`))}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label class="label" for="f-notes">${esc(t('field.notes'))}</label><textarea class="textarea" id="f-notes" name="notes" rows="2" maxlength="500">${esc(d.notes || '')}</textarea></div>
      </div>
    </details>
    <p class="form-error" role="alert"></p>
    <div class="flow-actions">
      <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('check')}<span>${esc(submitLabel)}</span></button>
      <button class="btn btn-ghost btn-block" type="button" data-action="cancel-edit">${esc(t('cancel'))}</button>
    </div>
  </form>`;
}

export function readItemForm(form) {
  const fd = new FormData(form);
  const v = (k) => String(fd.get(k) || '').trim();
  return {
    title: v('title'),
    kind: v('kind') || 'event',
    date: v('date') || null,
    time: v('time') || null,
    endTime: v('endTime') || null,
    timeLabel: v('timeLabel') || null,
    location: v('location') || null,
    forIds: fd.getAll('forIds').map(String),
    responsibleId: v('responsibleId') || null,
    remind: v('remind') || 'none',
    notes: v('notes') || null,
    repeat: v('repeat') || 'none',
    repeatUntil: v('repeatUntil') || null,
  };
}

export function formProblem(fields) {
  const problems = itemProblems(fields);
  if (problems.includes('title')) return t('form.needTitle');
  if (problems.includes('date')) return t('form.needDate');
  return '';
}

export function showFormError(form, message) {
  const el = form.querySelector('.form-error');
  if (!el) return;
  el.textContent = message;
  if (message) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
