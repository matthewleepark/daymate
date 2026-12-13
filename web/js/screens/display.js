// Kitchen display: #/display
//
// Turns any old tablet into a wall calendar (the thing Skylight and Hearth
// sell for $300 to $700). Big clock, today's plan, what not to forget, and a
// peek at tomorrow. It keeps the screen awake where the browser allows it,
// refreshes itself, and goes dark at night so it doesn't light up the kitchen.

import { store } from '../store.js';
import { t, fmtDate, fmtTime, capitalize } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, kindBadge, peopleChips, timeText, logoMark } from '../ui/html.js';
import { todoRow, statusTags } from '../ui/items.js';
import { refresh, today, go } from '../app.js';
import { overrideTheme } from '../ui/theme.js';
import { addDays, compareItems, expandItems, nowHHMM, timeToMinutes } from '../core/dates.js';
import { SCHEDULED_KINDS, TODO_KINDS } from '../core/family.js';

let clock = null;
let wakeLock = null;

const isNight = () => {
  const h = new Date().getHours();
  return h >= 21 || h < 6;
};

async function keepAwake() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen');
  } catch {
    wakeLock = null; // not allowed (battery saver) or not supported: the screen may sleep
  }
}

function onVisible() {
  if (document.visibilityState === 'visible') {
    keepAwake();
    refresh();
  }
}

export function enter() {
  overrideTheme(isNight() ? 'dark' : null);
  keepAwake();
  document.addEventListener('visibilitychange', onVisible);
  clearInterval(clock);
  // Redraw every 30 seconds: the clock, "now" and "next" move on by themselves.
  clock = setInterval(() => {
    overrideTheme(isNight() ? 'dark' : null);
    refresh();
  }, 30_000);
}

export function leave() {
  clearInterval(clock);
  clock = null;
  document.removeEventListener('visibilitychange', onVisible);
  wakeLock?.release?.().catch(() => {});
  wakeLock = null;
  overrideTheme(null);
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}

function bigRow(item, { now, next, past }) {
  const when = item.time ? fmtTime(item.time) : item.timeLabel ? t(`timeLabel.${item.timeLabel}`) : t('time.anytime');
  const driver = item.kind === 'pickup' ? store.member(item.responsibleId) : null;
  return `<li class="d-row${now ? ' is-now' : ''}${next ? ' is-next' : ''}${past ? ' is-past' : ''}">
    <span class="d-time">${esc(when)}${item.endTime ? `<small>– ${esc(fmtTime(item.endTime))}</small>` : ''}</span>
    <button class="d-card" type="button" data-action="open-item" data-id="${esc(item.id)}" data-date="${esc(item.occurrenceDate || '')}">
      ${kindBadge(item.kind, 'lg')}
      <span class="d-body">
        <span class="d-title">${esc(item.title)}${now ? ` <span class="tag tag-now">${esc(t('today.now'))}</span>` : ''}${next ? ` <span class="tag">${esc(t('today.next'))}</span>` : ''} ${statusTags(item)}</span>
        <span class="d-meta">${peopleChips(item.forIds)}${driver ? `<span class="where">${icon('car')}${esc(driver.name)}</span>` : ''}${item.location ? `<span class="where">${icon('map-pin')}${esc(item.location)}</span>` : ''}</span>
      </span>
    </button>
  </li>`;
}

export function render() {
  const td = today();
  const now = nowHHMM();
  const nowMin = timeToMinutes(now);
  const all = expandItems(store.items, addDays(td, -30), addDays(td, 1));
  const scheduled = all.filter((i) => i.date === td && SCHEDULED_KINDS.includes(i.kind)).sort(compareItems);
  const isPast = (i) => i.time && (i.endTime ? timeToMinutes(i.endTime) : timeToMinutes(i.time) + 60) < nowMin;
  const isNow = (i) => i.time && timeToMinutes(i.time) <= nowMin && !isPast(i);
  const next = scheduled.find((i) => i.time && timeToMinutes(i.time) > nowMin);
  // Keep the screen calm: what's left of today, plus the last thing that finished.
  const remaining = scheduled.filter((i) => !isPast(i));
  const shown = remaining.length ? remaining : scheduled.slice(-3);
  const todos = all.filter((i) => TODO_KINDS.includes(i.kind) && i.date && i.date <= td && !i.done).sort(compareItems).slice(0, 6);
  const tomorrow = all.filter((i) => i.date === addDays(td, 1) && SCHEDULED_KINDS.includes(i.kind)).sort(compareItems).slice(0, 4);
  const greeting = new Date().getHours() < 12 ? t('display.morning') : new Date().getHours() < 17 ? t('display.afternoon') : t('display.evening');

  return `<div class="kitchen">
    <header class="d-head">
      <div class="d-brand">${logoMark(36)}<span>${esc(store.household.name)}</span></div>
      <div class="d-controls">
        ${document.fullscreenEnabled ? `<button class="icon-button" type="button" data-action="display-full" aria-label="${esc(t('display.fullscreen'))}">${icon('maximize')}</button>` : ''}
        <button class="btn btn-sm btn-secondary" type="button" data-action="display-exit">${icon('x', { size: 20 })}<span>${esc(t('display.exit'))}</span></button>
      </div>
    </header>
    <div class="d-grid">
      <section class="d-now" aria-label="${esc(t('display.clock'))}">
        <p class="d-clock">${esc(fmtTime(now))}</p>
        <p class="d-date">${esc(capitalize(fmtDate(td, 'long')))}</p>
        <p class="d-greeting">${esc(greeting)}</p>
        <p class="d-summary">${esc(scheduled.length === 0 ? t('display.nothing') : t(scheduled.length === 1 ? 'display.oneThing' : 'display.things', { n: scheduled.length }))}</p>
        ${next ? `<div class="d-next"><span class="d-next-label">${esc(t('today.next'))}</span><strong>${esc(next.title)}</strong><span>${esc(timeText(next))}</span></div>` : ''}
      </section>
      <section class="d-today" aria-labelledby="d-today-title">
        <h2 id="d-today-title">${esc(t('display.today'))}</h2>
        ${shown.length ? `<ol class="d-list">${shown.map((i) => bigRow(i, { now: isNow(i), next: i === next, past: isPast(i) })).join('')}</ol>`
          : `<p class="d-empty">${icon('sun')}<span>${esc(t('today.emptySchedule'))}</span></p>`}
      </section>
      <section class="d-side">
        <div class="d-panel">
          <h2>${icon('bell', { size: 22 })}<span>${esc(t('today.dontForget'))}</span></h2>
          ${todos.length ? `<ul class="todo-list">${todos.map((i) => todoRow(i, { showDay: i.date !== td })).join('')}</ul>`
            : `<p class="d-empty small">${icon('check-circle')}<span>${esc(t('today.allDone'))}</span></p>`}
        </div>
        ${tomorrow.length ? `<div class="d-panel d-tomorrow">
          <h2>${icon('moon', { size: 22 })}<span>${esc(t('day.tomorrow'))}</span></h2>
          <ul class="d-mini">${tomorrow.map((i) => `<li><span>${esc(timeText(i) || t('time.anytime'))}</span><strong>${esc(i.title)}</strong></li>`).join('')}</ul>
        </div>` : ''}
      </section>
    </div>
    <p class="d-foot">${icon(store.connection === 'offline' ? 'cloud-off' : 'refresh', { size: 16 })}<span>${esc(store.connection === 'offline' ? t('sync.offline') : t('display.updates'))}</span></p>
  </div>`;
}

export const actions = {
  'display-exit': () => go('/today'),
  'display-full': () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  },
};

