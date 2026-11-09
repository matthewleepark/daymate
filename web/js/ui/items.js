// Shared pieces for showing and editing family items.

import { store } from '../store.js';
import { t, fmtDate, fmtTime, relativeDay, capitalize } from '../i18n.js';
import { icon, KIND_ICONS } from './icons.js';
import { esc, avatar, personChip, peopleChips, kindBadge, timeText } from './html.js';
import { sheet, toast } from './overlay.js';
import { attempt, refresh, today } from '../app.js';
import { KINDS, REMIND, REPEAT, TIME_LABELS, itemProblems } from '../core/family.js';
import { daysBetween, occurrence } from '../core/dates.js';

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
        <span class="tl-title">${esc(item.title)}${now ? ` <span class="tag tag-now">${esc(t('today.now'))}</span>` : ''}${next ? ` <span class="tag">${esc(t('today.next'))}</span>` : ''}${past ? ` <span class="tag tag-done">${icon('check')}${esc(t('today.past'))}</span>` : ''}</span>
        <span class="tl-meta">
          ${peopleChips(item.forIds)}
          ${driver ? `<span class="where">${icon('car')}${esc(driver.name)}</span>` : ''}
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

  const label = t(item.done ? 'reminders.markNotDone' : 'reminders.markDone', { title: item.title });
  const canTick = store.canMarkDone(item);
  return `<li class="todo-row${item.done ? ' is-done' : ''}">
    <button class="check-btn" type="button" data-action="toggle-done" data-id="${esc(item.id)}" data-date="${esc(item.occurrenceDate || '')}" aria-pressed="${item.done}" aria-label="${esc(label)}"${canTick ? '' : ' disabled'}>
      <span class="ring">${icon('check')}</span>
    </button>
    <button class="todo-main" type="button" data-action="open-item" data-id="${esc(item.id)}" data-date="${esc(item.occurrenceDate || '')}">
      <span class="todo-title">${esc(item.title)}</span>
      ${meta.length ? `<span class="todo-meta">${meta.join('')}</span>` : ''}
    </button>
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

// ---------- the item sheet ----------

function itemView(item) {
  const canEdit = store.canEdit(item);
  const canTick = store.canMarkDone(item) && !['event', 'appointment'].includes(item.kind);
  const doneBy = item.done ? store.member(item.doneBy) : null;
  return `
    <div class="confirm-kind">${kindBadge(item.kind, 'lg')}<span class="kind-label">${esc(t(`kind.${item.kind}`))}</span>
      ${item.done ? `<span class="tag tag-done">${icon('check')}${esc(doneBy ? t('item.doneBy', { name: doneBy.name }) : t('today.past'))}</span>` : ''}
    </div>
    <h2 id="sheet-title" class="sheet-title" style="margin-top:.8rem">${esc(item.title)}</h2>
    ${detailRows(item, { showRemind: true })}
    <div class="sheet-actions">
      ${canTick ? `<button class="btn ${item.done ? 'btn-secondary' : 'btn-primary'} btn-lg btn-block" type="button" data-action="item-done">${icon(item.done ? 'refresh' : 'check')}<span>${esc(t(item.done ? 'item.markNotDone' : 'item.markDone'))}</span></button>` : ''}
      ${canEdit ? `<div class="sheet-actions-row">
        <button class="btn btn-secondary" type="button" data-action="item-edit">${icon('edit')}<span>${esc(t('item.change'))}</span></button>
        <button class="btn btn-ghost-danger" type="button" data-action="item-delete">${icon('trash')}<span>${esc(t('item.delete'))}</span></button>
      </div>` : ''}
    </div>`;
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

export function openItemSheet(id, date = null) {
  const item = itemOn(id, date);
  if (!item) return;
  const repeating = (item.repeat || 'none') !== 'none';
  const show = () => {
    const current = itemOn(id, date);
    if (!current) return sheet.close();
    sheet.update(itemView(current));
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
