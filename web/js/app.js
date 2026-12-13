// Router, navigation shell and event wiring.
//
// Screens are plain modules with:
//   render(params, query) -> HTML string      (required)
//   enter(params, query)  -> reset screen state when you arrive
//   leave()               -> clean up (stop the microphone...)
//   mount(viewEl)         -> after the HTML is on the page
//   actions               -> { name: handler } for elements with data-action,
//                            data-submit (forms), data-change and data-input

import { store } from './store.js';
import { t, lang, dir, fmtTime } from './i18n.js';
import { icon } from './ui/icons.js';
import { esc, avatar, logoMark } from './ui/html.js';
import { sheet, toast, clearToast, initOverlay } from './ui/overlay.js';
import { openItemSheet, toggleDone, snoozeItem, answerAsk, claimItem, setPickupStatus } from './ui/items.js';
import { initSwipe } from './ui/swipe.js';
import { initPull } from './ui/pull.js';
import { initQuickAdd, closeQuickMenu } from './ui/quick.js';
import { openYouSheet } from './ui/you.js';
import { todayISO } from './core/dates.js';
import { clearOffline } from './sync.js';

import * as welcome from './screens/welcome.js';
import * as setup from './screens/setup.js';
import * as invite from './screens/invite.js';
import * as join from './screens/join.js';
import * as todayScreen from './screens/today.js';
import * as add from './screens/add.js';
import * as family from './screens/family.js';
import * as person from './screens/person.js';
import * as reminders from './screens/reminders.js';
import * as offline from './screens/offline.js';
import * as week from './screens/week.js';
import * as display from './screens/display.js';
import * as connect from './screens/connect.js';
import { openSuggestionsSheet, addSuggestion, skipSuggestion } from './ui/suggestions.js';

const SCREENS = { welcome, setup, invite, join, today: todayScreen, add, family, person, reminders, offline, week, display, connect };

const ROUTES = [
  { re: /^\/welcome$/, name: 'welcome', shell: 'bare', open: true, guestOnly: true },
  { re: /^\/setup$/, name: 'setup', shell: 'bare', open: true, guestOnly: true },
  { re: /^\/setup\/invite$/, name: 'invite', shell: 'bare' },
  { re: /^\/join\/([A-Za-z0-9-]+)$/, name: 'join', shell: 'bare', open: true, keys: ['code'] },
  { re: /^\/today$/, name: 'today', shell: 'app', tab: 'today' },
  { re: /^\/add(?:\/(speak|type|photo))?$/, name: 'add', shell: 'app', tab: 'add', keys: ['mode'] },
  { re: /^\/family$/, name: 'family', shell: 'app', tab: 'family' },
  { re: /^\/family\/([\w-]+)$/, name: 'person', shell: 'app', tab: 'family', keys: ['id'] },
  { re: /^\/reminders$/, name: 'reminders', shell: 'app', tab: 'reminders' },
  { re: /^\/week$/, name: 'week', shell: 'app', tab: 'family' },
  { re: /^\/display$/, name: 'display', shell: 'display' },
  { re: /^\/connect$/, name: 'connect', shell: 'app', tab: 'today' },
];
const OFFLINE_ROUTE = { name: 'offline', shell: 'bare', open: true };

let current = { route: null, params: {}, query: {}, key: '' };

export function today() {
  return todayISO();
}

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const q = raw.indexOf('?');
  const path = q >= 0 ? raw.slice(0, q) : raw;
  const query = q >= 0 ? Object.fromEntries(new URLSearchParams(raw.slice(q + 1))) : {};
  return { path, query };
}

/**
 * Go to a screen. replace: don't add a history entry. now: switch screens
 * before returning (keeps a tap's "user gesture", which the microphone needs).
 */
export function go(path, { replace = false, now = false } = {}) {
  const target = `#${path}`;
  if (location.hash === target) {
    onRoute();
    return;
  }
  if (now) {
    history.pushState(null, '', target);
    onRoute();
    return;
  }
  if (replace) {
    history.replaceState(null, '', target);
    onRoute();
  } else {
    location.hash = target;
  }
}

function onRoute() {
  const { path, query } = parseHash();
  let route = null;
  let params = {};

  if (store.offline) {
    route = OFFLINE_ROUTE;
  } else {
    for (const r of ROUTES) {
      const m = r.re.exec(path);
      if (m) {
        route = r;
        params = Object.fromEntries((r.keys || []).map((k, i) => [k, m[i + 1]]));
        break;
      }
    }
    const signedIn = Boolean(store.data);
    if (!route) return go(signedIn ? '/today' : '/welcome', { replace: true });
    if (!route.open && !signedIn) return go('/welcome', { replace: true });
    if (route.guestOnly && signedIn) return go('/today', { replace: true });
  }

  const key = `${route.name}:${path}?${new URLSearchParams(query)}`;
  const changed = key !== current.key;
  if (changed && current.route) SCREENS[current.route.name].leave?.();
  current = { route, params, query, key };
  if (changed) {
    if (sheet.isOpen) sheet.close();
    clearToast();
    SCREENS[route.name].enter?.(params, query);
  }
  render({ focus: changed });
  if (changed) window.scrollTo(0, 0);
}

function navLink(href, tab, label, iconName, cls) {
  const active = current.route?.tab === tab;
  return `<a class="${cls}" href="${href}"${active ? ' aria-current="page"' : ''}>${iconName}${label}</a>`;
}

function sidebar() {
  const me = store.me;
  const link = (href, tab, label, ic) =>
    navLink(href, tab, `<span>${esc(label)}</span>`, icon(ic), 'side-link');
  return `
    <aside class="sidebar">
      <a class="brand" href="#/today">${logoMark(40)}<span>${t('appName')}</span></a>
      <a class="btn btn-primary btn-lg btn-block side-add" href="#/add">${icon('plus')}<span>${esc(t('nav.addSomething'))}</span></a>
      <nav class="side-nav" aria-label="${esc(t('nav.main'))}">
        ${link('#/today', 'today', t('nav.today'), 'sun')}
        ${link('#/family', 'family', t('nav.family'), 'users')}
        ${link('#/reminders', 'reminders', t('nav.reminders'), 'list')}
      </nav>
      ${me ? `<button class="side-you" type="button" data-action="open-you" aria-label="${esc(t('nav.settings'))}">
        ${avatar(me, 'md')}<span><strong>${esc(me.name)}</strong><small>${esc(store.household?.name || '')}</small></span>
      </button>` : ''}
    </aside>`;
}

function tabbar() {
  const tab = (href, name, label, ic, extra = '') =>
    navLink(href, name, `<span>${esc(label)}</span>`, `<span class="tab-icon">${icon(ic)}</span>`, `tab ${extra}`);
  return `
    <nav class="tabbar" aria-label="${esc(t('nav.main'))}">
      ${tab('#/today', 'today', t('nav.today'), 'sun')}
      ${tab('#/family', 'family', t('nav.family'), 'users')}
      ${tab('#/add', 'add', t('nav.add'), 'plus', 'tab-add')}
      ${tab('#/reminders', 'reminders', t('nav.reminders'), 'list')}
    </nav>`;
}

/** "Offline. Showing your plan from 9:41 AM." at the top of every main screen. */
function netBanner() {
  if (store.connection !== 'offline') return '';
  const saved = store.savedAt ? new Date(store.savedAt) : null;
  const time = saved ? fmtTime(`${String(saved.getHours()).padStart(2, '0')}:${String(saved.getMinutes()).padStart(2, '0')}`) : '';
  const pending = store.pending
    ? `<span class="net-pending">${esc(t(store.pending === 1 ? 'sync.pendingOne' : 'sync.pendingMany', { n: store.pending }))}</span>`
    : '';
  return `<div class="net-banner" role="status">
    <span class="net-icon">${icon('cloud-off')}</span>
    <span class="net-text"><strong>${esc(t('sync.offline'))}</strong> ${esc(time ? t('sync.showingFrom', { time }) : t('sync.showingSaved'))}${pending}</span>
    <button class="btn btn-sm btn-ghost" type="button" data-action="sync-now">${esc(t('sync.tryNow'))}</button>
  </div>`;
}

/** Draw the current screen. Call after anything changes. */
export function render({ focus = false } = {}) {
  if (!current.route) return;
  const screen = SCREENS[current.route.name];
  const app = document.getElementById('app');
  document.documentElement.lang = lang();
  document.documentElement.dir = dir();
  const body = screen.render(current.params, current.query);
  app.removeAttribute('aria-busy');
  if (current.route.shell === 'app') {
    app.className = `app app-shell${store.connection === 'offline' ? ' is-offline' : ''}`;
    app.innerHTML = `${sidebar()}<main id="view" class="view" tabindex="-1">${netBanner()}${body}</main>${tabbar()}`;
  } else if (current.route.shell === 'display') {
    app.className = 'app app-display';
    app.innerHTML = `<main id="view" class="view view-display" tabindex="-1">${body}</main>`;
  } else {
    app.className = 'app app-bare';
    app.innerHTML = `<main id="view" class="view view-bare" tabindex="-1">${body}</main>`;
  }
  const view = document.getElementById('view');
  if (focus) view.classList.add('entering');
  screen.mount?.(view, current.params, current.query);
  if (focus) {
    const heading = view.querySelector('h1');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  }
}

export const refresh = () => render();

/** Friendly words for an error from the repo. */
export function errorText(err) {
  switch (err?.code) {
    case 'offline': return t('error.offline');
    case 'signed_out': return t('error.signedOut');
    case 'not_allowed':
    case 'managers_only': return t('error.notAllowed');
    case 'too_many_tries':
    case 'ai_busy': return t('error.busy');
    case 'code_not_found': return t('signin.notFound');
    case 'code_expired': return t('signin.expired');
    case 'item_not_found': return t('item.gone');
    case 'pending_sync': return t('sync.notYet');
    case 'bad_phone': return t('phone.bad');
    case 'already_theirs': return t('ask.alreadyTheirs');
    case 'already_done': return t('ask.alreadyDone');
    case 'needs_server': return t('conn.needsServer');
    default: return t('error.generic');
  }
}

/** Run an action; show a toast if it fails; send to welcome if signed out. */
export async function attempt(fn) {
  try {
    return await fn();
  } catch (err) {
    console.error(err);
    if (err?.status === 401) {
      store.data = null;
      clearOffline(); // the session ended: don't keep the family's plan on this device
      sheet.close();
      toast(t('error.signedOut'));
      go('/welcome', { replace: true });
      return undefined;
    }
    toast(errorText(err));
    return undefined;
  }
}

const globalActions = {
  'open-item': (el) => openItemSheet(el.dataset.id, el.dataset.date || null),
  'toggle-done': (el) => toggleDone(el.dataset.id, el, el.dataset.date || null),
  'sg-review': () => openSuggestionsSheet(),
  'sg-open': (el) => openSuggestionsSheet(el.dataset.id),
  'sg-add': (el) => addSuggestion(el.dataset.id),
  'sg-skip': (el) => skipSuggestion(el.dataset.id),
  'ask-yes': (el) => answerAsk(el.dataset.id, true),
  'ask-no': (el) => answerAsk(el.dataset.id, false),
  'claim-row': (el) => claimItem(el.dataset.id, { date: el.dataset.date || null }),
  'pickup-status': (el) => setPickupStatus(el.dataset.id, el.dataset.date || null, el.dataset.status),
  'sync-now': async (el) => {
    el.disabled = true;
    const ok = await store.repo.tryReconnect?.();
    if (!ok) {
      el.disabled = false;
      toast(t('sync.stillOffline'));
    }
  },
  'open-you': () => openYouSheet(),
  'close-sheet': () => sheet.close(),
  skip: () => document.getElementById('view')?.focus(),
};

function findHandler(el, name) {
  if (el.closest('#sheet') && sheet.actions?.[name]) return sheet.actions[name];
  const screen = current.route && SCREENS[current.route.name];
  return screen?.actions?.[name] || globalActions[name] || null;
}

function wireEvents() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const handler = findHandler(el, el.dataset.action);
    if (handler) {
      e.preventDefault();
      handler(el, e);
    }
  });
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-submit]');
    if (!form) return;
    e.preventDefault();
    findHandler(form, form.dataset.submit)?.(form, e);
  });
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-change]');
    if (el) findHandler(el, el.dataset.change)?.(el, e);
  });
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-input]');
    if (el) findHandler(el, el.dataset.input)?.(el, e);
  });
  window.addEventListener('hashchange', onRoute);
}

/** Someone is typing or in the middle of adding: don't redraw under them. */
function busy() {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
  return ['add', 'setup', 'invite', 'join'].includes(current.route?.name);
}

async function readClipboard() {
  try {
    return (await navigator.clipboard.readText()).trim();
  } catch {
    return '';
  }
}

/** Paste from the clipboard into Add. Must run from a tap (browsers ask permission). */
export async function pasteToAdd() {
  const text = await readClipboard();
  if (text) go(`/add/type?text=${encodeURIComponent(text.slice(0, 500))}`);
  else {
    go('/add/type?paste=1');
    toast(t('paste.empty'));
  }
}

export function startApp() {
  initOverlay();
  wireEvents();
  store.hooks.onChange = () => {
    if (!current.route || busy()) return;
    render();
    if (sheet.isOpen && sheet.itemId && !store.item(sheet.itemId)) sheet.close();
  };
  store.hooks.onSynced = ({ sent = 0, dropped = 0 } = {}) => {
    if (dropped) toast(t(dropped === 1 ? 'sync.refusedOne' : 'sync.refusedMany', { n: dropped }));
    else toast(sent ? t(sent === 1 ? 'sync.backSentOne' : 'sync.backSentMany', { n: sent }) : t('sync.back'));
  };
  initSwipe({
    onDone: (id, date) => {
      store.setPrefs({ swipeTipDismissed: true });
      toggleDone(id, null, date);
    },
    onSnooze: (id) => {
      store.setPrefs({ swipeTipDismissed: true });
      snoozeItem(id).then((ok) => { if (!ok) render(); });
    },
  });
  initPull({
    canPull: () => current.route?.shell === 'app' && !sheet.isOpen,
    onRefresh: async () => {
      if (store.repo.refreshQuietly) await store.repo.refreshQuietly();
      render();
    },
  });
  initQuickAdd((key) => {
    closeQuickMenu();
    if (key === 'paste') pasteToAdd();
    else if (key === 'speak') go('/add/speak?auto=1', { now: true });
    else go(`/add/${key}`);
  });
  onRoute();
  store.repo.start?.();
}
