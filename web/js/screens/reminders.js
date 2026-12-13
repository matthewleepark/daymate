// Screen 6: Reminders. Things to do and things to remember, grouped by when.

import { store } from '../store.js';
import { t } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, pageHeader } from '../ui/html.js';
import { todoRow } from '../ui/items.js';
import { refresh, today } from '../app.js';
import { addDays, compareItems, expandItems } from '../core/dates.js';
import { TODO_KINDS } from '../core/family.js';

let doneOpen = false;

export function enter() {
  doneOpen = false;
}

// A weekly chore should appear once under "Coming up", not eight times.
function firstOfEachSeries(list) {
  const seen = new Set();
  return list.filter((i) => {
    if ((i.repeat || 'none') === 'none') return true;
    if (seen.has(i.id)) return false;
    seen.add(i.id);
    return true;
  });
}

function showSwipeTip() {
  return !store.prefs.swipeTipDismissed && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

export function render() {
  const td = today();
  const tomorrow = addDays(td, 1);
  const me = store.me;
  const filter = store.prefs.reminderFilter === 'mine' ? 'mine' : 'everyone';
  const mine = (i) => i.responsibleId === me.id || (!i.responsibleId && i.forIds.includes(me.id));

  const all = expandItems(store.items, addDays(td, -60), addDays(td, 60))
    .filter((i) => TODO_KINDS.includes(i.kind) && (filter === 'everyone' || mine(i)));
  const open = all.filter((i) => !i.done).sort(compareItems);
  const groups = [
    ['late', open.filter((i) => i.date && i.date < td)],
    ['today', open.filter((i) => i.date === td)],
    ['tomorrow', open.filter((i) => i.date === tomorrow)],
    ['later', firstOfEachSeries(open.filter((i) => i.date && i.date > tomorrow))],
    ['anytime', open.filter((i) => !i.date)],
  ].filter(([, list]) => list.length);
  const done = all.filter((i) => i.done).sort((a, b) => String(b.doneAt || '').localeCompare(String(a.doneAt || ''))).slice(0, 15);

  const groupHtml = groups.map(([key, list]) => `
    <section class="group${key === 'late' ? ' is-late' : ''}" aria-labelledby="g-${key}">
      <h2 class="group-title" id="g-${key}">${esc(t(`reminders.${key}`))}<span class="count">${list.length}</span></h2>
      <ul class="todo-list">${list.map((i) => todoRow(i, { showDay: key === 'late' || key === 'later' })).join('')}</ul>
    </section>`).join('');

  return `<div class="page">
    ${pageHeader({ title: t('reminders.title'), sub: t('reminders.sub') })}
    <div class="toolbar">
      <div class="segmented" role="group" aria-label="${esc(t('nav.reminders'))}">
        <button type="button" data-action="filter" data-filter="everyone" aria-pressed="${filter === 'everyone'}">${esc(t('reminders.everyone'))}</button>
        <button type="button" data-action="filter" data-filter="mine" aria-pressed="${filter === 'mine'}">${esc(t('reminders.mine'))}</button>
      </div>
      <a class="btn btn-secondary btn-sm" href="#/add/type">${icon('plus', { size: 20 })}<span>${esc(t('reminders.add'))}</span></a>
    </div>
    ${showSwipeTip() ? `<p class="tip tip-card">${icon('hand', { size: 20 })}<span>${esc(t('swipe.tip'))}</span>
      <button class="icon-button" type="button" data-action="swipe-tip-close" aria-label="${esc(t('close'))}">${icon('x', { size: 20 })}</button></p>` : ''}
    ${groupHtml || `<p class="empty" style="margin-top:1.5rem">${icon('check-circle')}<span>${esc(t('reminders.empty'))}</span></p>`}
    ${done.length ? `
      <details class="group"${doneOpen ? ' open' : ''}>
        <summary class="group-title" data-action="toggle-done-group">${esc(t('reminders.done'))}<span class="count">${done.length}</span>${icon('chevron-down', { size: 20 })}</summary>
        <ul class="todo-list">${done.map((i) => todoRow(i)).join('')}</ul>
      </details>` : ''}
  </div>`;
}

export const actions = {
  'swipe-tip-close': () => {
    store.setPrefs({ swipeTipDismissed: true });
    refresh();
  },
  filter: (el) => {
    store.setPrefs({ reminderFilter: el.dataset.filter });
    refresh();
  },
  'toggle-done-group': () => {
    doneOpen = !doneOpen;
    refresh();
  },
};
