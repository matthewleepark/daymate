// Screen 3: Today. The most important screen: what is happening now and what
// needs attention, without showing everything at once.

import { store } from '../store.js';
import { t, tn, fmtDate, fmtTime, locale, capitalize, relativeDay } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, pageHeader, avatar, kindBadge, peopleChips, timeText, names } from '../ui/html.js';
import { timelineRow, todoRow, pickupStepper, contactsFor, mapsHref, openItemSheet, repeatText } from '../ui/items.js';
import { refresh, today, attempt } from '../app.js';
import { buildCheckIn } from '../core/checkin.js';
import { compareItems, nowHHMM, timeToMinutes, expandItems, addDays, itemMinutes, occurrence } from '../core/dates.js';
import { findAttention } from '../core/attention.js';
import { attentionRow } from '../ui/attention.js';
import { suggestionsCard, openSuggestionsSheet } from '../ui/suggestions.js';
import { telHref } from '../core/family.js';
import { pushState, enablePush, isSubscribed } from '../push.js';
import { toast } from '../ui/overlay.js';

let pushSubscribed = null; // null = not checked yet

/** Today's occurrences of everything, plus anything still open from the last two months. */
function visibleItems(td) {
  return expandItems(store.items, addDays(td, -60), addDays(td, 1));
}
import { SCHEDULED_KINDS, TODO_KINDS } from '../core/family.js';

const COLLAPSED = 5;
let showAll = false;
let speaking = false;
let openOnMount = null; // a notification asked to show one item
let showFound = false; // a notification said "Daymate found new things"

function stopSpeaking() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  speaking = false;
}

export function enter(_params, query = {}) {
  showAll = false;
  stopSpeaking();
  openOnMount = query.item ? { id: query.item, date: query.date || null } : null;
  showFound = Boolean(query.suggestions);
}

/** A one-time offer to bring in calendars (until someone connects one or says not now). */
function connectCard() {
  if (store.connections.length || store.prefs.connectPromptDismissed || store.me.access === 'own') return '';
  return `<section class="nudge connect-nudge" aria-labelledby="cn-title">
    <div class="nudge-icon">${icon('calendar')}</div>
    <div><h2 id="cn-title">${esc(t('conn.nudgeTitle'))}</h2><p>${esc(t('conn.nudgeText'))}</p>
      <div class="nudge-actions">
        <a class="btn btn-primary btn-sm" href="#/connect">${esc(t('conn.nudgeGo'))}</a>
        <button class="btn btn-ghost btn-sm" type="button" data-action="connect-later">${esc(t('today.pushLater'))}</button>
      </div>
    </div>
  </section>`;
}
export function leave() {
  stopSpeaking();
}

function partOfDay() {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

function whenWords(item) {
  if (item.time) return fmtTime(item.time);
  if (item.timeLabel) return t(`timeLabel.${item.timeLabel}`);
  return '';
}

/** The check-in as finished sentences in the current language. */
function checkIn() {
  const ci = buildCheckIn({ items: visibleItems(today()), today: today(), now: nowHHMM() });
  const lines = ci.lines.map((line) => {
    const it = line.item;
    switch (line.type) {
      case 'count':
        return tn(line.evening ? 'checkin.tomorrow' : 'checkin.today', line.n);
      case 'event':
        if (it.time) return t('checkin.event', { title: it.title, time: fmtTime(it.time) });
        if (it.timeLabel) return t('checkin.eventLabel', { title: it.title, time: whenWords(it) });
        return t('checkin.eventAnytime', { title: it.title });
      case 'pickup':
        return t(it.time ? 'checkin.pickup' : 'checkin.pickupLabel', { name: store.member(it.responsibleId)?.name || '', title: it.title, time: it.time ? whenWords(it) : whenWords(it).toLocaleLowerCase(locale()) });
      case 'remember':
        return t('checkin.remember', { title: it.title });
      default:
        return t('checkin.task', { title: it.title });
    }
  });
  return { evening: ci.evening, lines };
}

function checkInCard() {
  const { evening, lines } = checkIn();
  const canSpeak = 'speechSynthesis' in window;
  return `
    <section class="checkin" aria-labelledby="ci-title">
      <div class="checkin-head">
        <h2 class="checkin-title" id="ci-title">${icon(evening ? 'moon' : 'sunrise')}<span>${esc(t(evening ? 'today.checkinEvening' : 'today.checkinMorning'))}</span></h2>
        ${canSpeak ? `<button class="btn btn-sm btn-secondary" type="button" data-action="listen" aria-pressed="${speaking}">${icon(speaking ? 'stop' : 'volume', { size: 20 })}<span>${esc(t(speaking ? 'today.stop' : 'today.listen'))}</span></button>` : ''}
      </div>
      <div class="checkin-lines">${lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
      <p class="checkin-when">${esc(t('today.checkinWhen', { time: fmtTime(store.household.checkinTime) }))}
        <button type="button" data-action="open-you">${esc(t('today.change'))}</button></p>
    </section>`;
}

/** A gentle, dismissable offer to turn on reminders (server mode only). */
function pushCard() {
  if (pushState() !== 'ok' || pushSubscribed !== false || store.prefs.pushPromptDismissed) return '';
  return `<section class="nudge" aria-labelledby="nudge-title">
    <div class="nudge-icon">${icon('bell')}</div>
    <div><h2 id="nudge-title">${esc(t('today.pushTitle'))}</h2><p>${esc(t('today.pushText'))}</p>
      <div class="nudge-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="push-on">${esc(t('push.on'))}</button>
        <button class="btn btn-ghost btn-sm" type="button" data-action="push-later">${esc(t('today.pushLater'))}</button>
      </div>
    </div>
  </section>`;
}

/** "Thu · 3:15 PM", "Today · After school". */
function shortWhen(item) {
  return [item.date ? relativeDay(item.date, today()) : '', timeText(item)].filter(Boolean).join(' · ');
}

/** Someone asked me "can you take this?": the most important thing on the screen. */
function askCards() {
  const me = store.me;
  const mine = store.items.filter((i) => i.askTo === me.id && !i.done);
  if (!mine.length) return '';
  return mine.map((raw) => {
    const item = raw.askDate ? occurrence(raw, raw.askDate) : raw;
    const by = store.member(raw.askBy);
    const repeat = !raw.askDate && (raw.repeat || 'none') !== 'none' ? repeatText(raw) : '';
    return `<section class="ask-card" aria-labelledby="ask-${esc(raw.id)}">
      <p class="ask-from" id="ask-${esc(raw.id)}">${avatar(by, 'sm')}<span><strong>${esc(t('ask.asks', { name: by?.name || '' }))}</strong></span></p>
      <button class="ask-item" type="button" data-action="open-item" data-id="${esc(raw.id)}" data-date="${esc(raw.askDate || '')}">
        ${kindBadge(item.kind)}
        <span class="tl-body"><span class="tl-title">${esc(item.title)}</span>
          <span class="tl-meta"><span>${esc(repeat || shortWhen(item))}</span>${item.location ? `<span class="where">${icon('map-pin')}${esc(item.location)}</span>` : ''}${peopleChips(item.forIds)}</span></span>
      </button>
      ${raw.askNote ? `<p class="ask-note">“${esc(raw.askNote)}”</p>` : ''}
      <div class="ask-actions">
        <button class="btn btn-primary btn-lg" type="button" data-action="ask-yes" data-id="${esc(raw.id)}">${icon('check')}<span>${esc(t('ask.yes'))}</span></button>
        <button class="btn btn-secondary btn-lg" type="button" data-action="ask-no" data-id="${esc(raw.id)}">${esc(t('ask.no'))}</button>
      </div>
    </section>`;
  }).join('');
}

/** The pickup I'm doing soon: one big card with everything a grandparent needs. */
function pickupHero(all, td, nowMin) {
  const me = store.me;
  const mine = all
    .filter((i) => i.date === td && i.kind === 'pickup' && i.responsibleId === me.id && !i.done)
    .sort(compareItems);
  const soon = mine.find((i) => {
    const at = itemMinutes(i);
    if (at < 0) return true; // no time: show it all day
    return nowMin >= at - 180 && nowMin <= at + 120;
  });
  if (!soon) return '';
  const contacts = contactsFor(soon);
  const minutesAway = soon.time ? timeToMinutes(soon.time) - nowMin : null;
  const countdown = minutesAway != null && minutesAway > 0 && minutesAway <= 90 ? t('pickup.inMinutes', { n: minutesAway }) : '';
  return `<section class="pickup-hero" aria-labelledby="hero-title">
    <div class="hero-glow" aria-hidden="true"></div>
    <p class="hero-eyebrow">${icon('car', { size: 20 })}<span>${esc(t('pickup.yours'))}</span>${countdown ? `<span class="hero-countdown">${esc(countdown)}</span>` : ''}</p>
    <h2 class="hero-title" id="hero-title"><button type="button" data-action="open-item" data-id="${esc(soon.id)}" data-date="${esc(soon.occurrenceDate || '')}">${esc(soon.title)}</button></h2>
    <p class="hero-when">${esc(timeText(soon) || t('time.anytime'))}${soon.location ? ` · ${esc(soon.location)}` : ''}</p>
    ${soon.forIds.length ? `<p class="hero-kids">${peopleChips(soon.forIds)}</p>` : ''}
    ${pickupStepper(soon)}
    <div class="hero-actions">
      ${soon.location ? `<a class="btn btn-hero" href="${esc(mapsHref(soon.location))}" target="_blank" rel="noopener">${icon('navigation')}<span>${esc(t('contact.directions'))}</span></a>` : ''}
      ${contacts[0] ? `<a class="btn btn-hero" href="${esc(telHref(contacts[0].phone))}">${icon('phone')}<span>${esc(t('contact.call', { name: contacts[0].name }))}</span></a>` : ''}
    </div>
  </section>`;
}

/** Unowned things, clashes and unanswered asks in the coming week. */
function attentionCard(td) {
  if (store.me.access === 'own') return '';
  const list = findAttention({ items: store.items, today: td, nowTime: nowHHMM(), days: 7 });
  if (!list.length) return '';
  return `<section class="attention" aria-labelledby="att-title">
    <div class="attention-head">
      <h2 id="att-title">${icon('flag', { size: 20 })}<span>${esc(t('attention.title'))}</span><span class="count">${list.length}</span></h2>
      <a class="attention-more" href="#/week">${esc(t('attention.week'))}${icon('chevron-right', { size: 18, cls: 'flip-rtl' })}</a>
    </div>
    <ul class="att-list">${list.slice(0, 3).map((a) => attentionRow(a, td)).join('')}</ul>
  </section>`;
}

function addTiles() {
  const tile = (href, ic, tone, label, hint) =>
    `<a class="tile" href="${href}"><span class="tile-icon ${tone}">${icon(ic)}</span><span>${esc(label)}<small>${esc(hint)}</small></span></a>`;
  return `<div class="tiles">
    ${tile('#/add/speak', 'mic', 'tone-sage', t('today.speak'), t('today.speakHint'))}
    ${tile('#/add/type', 'edit', 'tone-sand', t('today.type'), t('today.typeHint'))}
    ${tile('#/add/photo', 'camera', 'tone-sky', t('today.photo'), t('today.photoHint'))}
  </div>`;
}

export function render() {
  const me = store.me;
  const td = today();
  const nowMin = timeToMinutes(nowHHMM());

  const header = pageHeader({
    eyebrow: capitalize(fmtDate(td, 'long')),
    title: t(`today.greeting.${partOfDay()}`, { name: me.name }),
    sub: t('today.sub'),
  });

  if (store.items.length === 0) {
    return `<div class="page">${header}
      ${suggestionsCard()}
      <section class="welcome-card">
        <h2>${esc(t('today.firstTitle'))}</h2>
        <p>${esc(t('today.firstText'))}</p>
        ${addTiles()}
        <a class="connect-link" href="#/connect">${icon('calendar', { size: 20 })}<span>${esc(t('conn.firstLink'))}</span>${icon('chevron-right', { size: 18, cls: 'flip-rtl' })}</a>
      </section>
    </div>`;
  }

  const all = visibleItems(td);
  const scheduled = all.filter((i) => i.date === td && SCHEDULED_KINDS.includes(i.kind)).sort(compareItems);
  const isPast = (i) => {
    if (!i.time) return false;
    const end = i.endTime ? timeToMinutes(i.endTime) : timeToMinutes(i.time) + 60;
    return end < nowMin;
  };
  const isNow = (i) => i.time && timeToMinutes(i.time) <= nowMin && !isPast(i);
  const upcoming = scheduled.filter((i) => !isPast(i));
  const next = scheduled.find((i) => i.time && timeToMinutes(i.time) > nowMin);
  const visible = showAll || scheduled.length <= COLLAPSED ? scheduled : upcoming.slice(0, COLLAPSED - 1);
  const hidden = scheduled.length - visible.length;

  const todos = all
    .filter((i) => TODO_KINDS.includes(i.kind) && i.date && i.date <= td && (!i.done || i.date === td))
    .sort((a, b) => Number(a.done) - Number(b.done) || compareItems(a, b));

  const action = `${askCards()}${pickupHero(all, td, nowMin)}`;

  return `
    <div class="page page-wide">
      ${header}
      ${action ? `<div class="today-action">${action}</div>` : ''}
      <div class="today-grid">
        <div class="ga-checkin">${suggestionsCard()}${checkInCard()}${attentionCard(td)}${connectCard()}${pushCard()}</div>

        <section class="section ga-schedule" aria-labelledby="sched-title">
          <div class="section-head">
            <h2 class="section-title" id="sched-title">${esc(t('today.schedule'))}</h2>
            <span class="section-meta">${esc(tn('today.count', scheduled.length))}</span>
          </div>
          ${scheduled.length
            ? `<ol class="timeline">${visible.map((i) => timelineRow(i, { past: isPast(i), next: i === next, now: isNow(i) })).join('')}</ol>`
            : `<p class="empty">${icon('sun')}<span>${esc(t('today.emptySchedule'))}</span></p>`}
          ${hidden > 0 || (showAll && scheduled.length > COLLAPSED)
            ? `<button class="btn btn-ghost show-more" type="button" data-action="toggle-more">${icon(showAll ? 'chevron-down' : 'plus', { size: 20 })}<span>${esc(showAll ? t('today.showLess') : t('today.showMore', { n: hidden }))}</span></button>`
            : ''}
        </section>

        <section class="section ga-todos" aria-labelledby="todo-title">
          <div class="section-head"><h2 class="section-title" id="todo-title">${esc(t('today.dontForget'))}</h2></div>
          ${todos.length
            ? `<ul class="todo-list">${todos.map((i) => todoRow(i, { showDay: i.date !== td })).join('')}</ul>`
            : `<p class="empty">${icon('check-circle')}<span>${esc(t('today.allDone'))}</span></p>`}
        </section>

        <section class="section ga-add" aria-labelledby="add-title">
          <div class="section-head"><h2 class="section-title" id="add-title">${esc(t('today.addSomething'))}</h2></div>
          ${addTiles()}
        </section>
      </div>
    </div>`;
}

export function mount() {
  if (openOnMount) {
    const { id, date } = openOnMount;
    openOnMount = null;
    history.replaceState(null, '', '#/today');
    if (store.item(id)) openItemSheet(id, date);
  }
  if (showFound) {
    showFound = false;
    history.replaceState(null, '', '#/today');
    if (store.suggestions.length) openSuggestionsSheet();
  }
  if (pushSubscribed === null && pushState() === 'ok') {
    isSubscribed().then((on) => {
      pushSubscribed = on;
      if (!on) refresh();
    });
  }
}

export const actions = {
  'push-on': async () => {
    const ok = await attempt(enablePush);
    if (ok) {
      pushSubscribed = true;
      toast(t('push.active'));
    } else if (ok === false) {
      toast(t('push.failed'));
    }
    refresh();
  },
  'connect-later': () => {
    store.setPrefs({ connectPromptDismissed: true });
    refresh();
  },
  'push-later': () => {
    store.setPrefs({ pushPromptDismissed: true });
    refresh();
  },
  'toggle-more': () => {
    showAll = !showAll;
    refresh();
  },
  listen: () => {
    if (speaking) {
      stopSpeaking();
      refresh();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(checkIn().lines.join(' '));
    utterance.lang = locale();
    utterance.rate = 0.95;
    utterance.onend = utterance.onerror = () => {
      speaking = false;
      refresh();
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    speaking = true;
    refresh();
  },
};
