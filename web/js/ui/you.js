// "You and this device": language, text size, check-in time, privacy.

import { store } from '../store.js';
import { t, LANGUAGES, lang, setLanguage } from '../i18n.js';
import { icon } from './icons.js';
import { esc, avatar } from './html.js';
import { sheet, toast } from './overlay.js';
import { attempt, refresh, go } from '../app.js';
import { pushState, enablePush, disablePush, isSubscribed } from '../push.js';
import { applyTheme } from './theme.js';

let pushOn = false;

function feedUrl(token) {
  const base = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}`;
  return `${base}api/feed/${token}.ics`;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function pushSection() {
  const state = pushState();
  const messages = {
    local: t('push.local'), 'server-off': t('push.serverOff'), unsupported: t('push.unsupported'),
    'ios-needs-install': t('push.ios'), denied: t('push.denied'),
  };
  let body;
  if (state !== 'ok') body = `<p class="help">${esc(messages[state])}</p>`;
  else if (pushOn) body = `<p class="help">${icon('check', { size: 18, cls: 'inline' })}${esc(t('push.active'))}</p>
      <div class="sheet-actions-row" style="margin-top:.7rem">
        <button class="btn btn-secondary" type="button" data-action="push-test">${icon('bell')}<span>${esc(t('push.test'))}</span></button>
        <button class="btn btn-ghost" type="button" data-action="push-off">${esc(t('push.off'))}</button>
      </div>`;
  else body = `<p class="help">${esc(t('push.help'))}</p>
      <button class="btn btn-primary btn-block" type="button" data-action="push-on" style="margin-top:.7rem">${icon('bell')}<span>${esc(t('push.on'))}</span></button>`;
  return `<div class="sheet-section"><h3>${icon('bell', { size: 20 })}${esc(t('push.title'))}</h3>${body}</div>`;
}

function feedSection() {
  if (store.mode !== 'server') return `<div class="sheet-section"><h3>${icon('calendar', { size: 20 })}${esc(t('feed.title'))}</h3><p class="help">${esc(t('feed.local'))}</p></div>`;
  const token = store.me?.feedToken;
  const url = token ? feedUrl(token) : '';
  return `<div class="sheet-section">
    <h3>${icon('calendar', { size: 20 })}${esc(t('feed.title'))}</h3>
    <p class="help">${esc(t('feed.help'))}</p>
    ${token ? `
      <p class="code-box" style="font-size:.85rem;word-break:break-all;text-align:start;padding:.8rem">${esc(url)}</p>
      <div class="sheet-actions">
        <button class="btn btn-primary btn-block" type="button" data-action="feed-copy" data-url="${esc(url)}">${icon('copy')}<span>${esc(t('feed.copy'))}</span></button>
        <a class="btn btn-secondary btn-block" href="${esc(url.replace(/^https?:/, 'webcal:'))}">${icon('calendar')}<span>${esc(t('feed.apple'))}</span></a>
        <button class="btn btn-ghost btn-block" type="button" data-action="feed-new">${icon('refresh')}<span>${esc(t('feed.new'))}</span></button>
      </div>
      <p class="help" style="margin-top:.8rem">${esc(t('feed.google'))}</p>`
    : `<button class="btn btn-secondary btn-block" type="button" data-action="feed-create" style="margin-top:.7rem">${icon('calendar')}<span>${esc(t('feed.create'))}</span></button>`}
  </div>`;
}

const SIZES = ['regular', 'large', 'larger'];
const THEMES = [['auto', 'contrast'], ['light', 'sun'], ['dark', 'moon']];

function view() {
  const me = store.me;
  const household = store.household;
  const manager = store.isManager();
  const server = store.mode === 'server';
  const size = store.prefs.textSize || 'regular';
  return `
    <div class="person-hero" style="margin-top:0">${avatar(me, 'lg')}
      <div><h2 id="sheet-title" class="sheet-title" style="margin:0">${esc(me.name)}</h2><p class="muted">${esc(household.name)}</p></div>
    </div>

    <div class="field">
      <label class="label" for="y-lang">${icon('globe', { size: 18, cls: 'inline' })} ${esc(t('you.language'))}</label>
      <select class="select" id="y-lang" data-change="you-lang">
        ${LANGUAGES.map((l) => `<option value="${l.code}"${l.code === lang() ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}
      </select>
    </div>

    <div class="field">
      <span class="label" id="y-size">${esc(t('you.textSize'))}</span>
      <div class="segmented" role="group" aria-labelledby="y-size">
        ${SIZES.map((s, i) => `<button type="button" data-action="you-size" data-size="${s}" aria-pressed="${s === size}" style="font-size:${1 + i * 0.12}rem">${esc(t(`you.text.${s}`))}</button>`).join('')}
      </div>
    </div>

    <div class="field">
      <span class="label" id="y-theme">${esc(t('you.theme'))}</span>
      <div class="segmented segmented-icons" role="group" aria-labelledby="y-theme">
        ${THEMES.map(([key, ic]) => `<button type="button" data-action="you-theme" data-theme="${key}" aria-pressed="${(store.prefs.theme || 'auto') === key}">${icon(ic, { size: 18 })}<span>${esc(t(`you.theme.${key}`))}</span></button>`).join('')}
      </div>
    </div>

    <form class="field" data-submit="you-phone">
      <label class="label" for="y-phone">${icon('phone', { size: 18, cls: 'inline' })} ${esc(t('phone.label'))} <span class="muted">(${esc(t('optional'))})</span></label>
      <div class="inline-form">
        <input class="input" type="tel" id="y-phone" name="phone" maxlength="25" autocomplete="tel" inputmode="tel" value="${esc(me.phone || '')}" placeholder="${esc(t('phone.placeholder'))}">
        <button class="btn btn-secondary" type="submit">${esc(t('save'))}</button>
      </div>
      <p class="help">${esc(t('phone.help'))}</p>
    </form>

    <form class="field" data-submit="you-checkin">
      <label class="label" for="y-checkin">${esc(t('you.checkin'))}</label>
      <div class="inline-form">
        <input class="input" type="time" id="y-checkin" name="checkinTime" value="${esc(household.checkinTime)}"${manager ? '' : ' disabled'}>
        ${manager ? `<button class="btn btn-secondary" type="submit">${esc(t('save'))}</button>` : ''}
      </div>
      <p class="help">${esc(manager ? t('you.checkinHelp') : t('you.managersOnly'))}</p>
    </form>

    ${manager ? `<form class="field" data-submit="you-family">
      <label class="label" for="y-family">${esc(t('you.familyName'))}</label>
      <div class="inline-form">
        <input class="input" id="y-family" name="name" maxlength="60" value="${esc(household.name)}">
        <button class="btn btn-secondary" type="submit">${esc(t('save'))}</button>
      </div>
    </form>` : ''}

    ${pushSection()}
    ${feedSection()}

    <div class="sheet-section">
      <h3>${icon('link', { size: 20 })}${esc(t('conn.settingsTitle'))}</h3>
      <p class="help">${esc(store.connections.length ? t('conn.settingsOn', { n: store.connections.length }) : t('conn.settingsOff'))}</p>
      <button class="btn btn-secondary btn-block" type="button" data-action="you-connect" style="margin-top:.7rem">${icon('calendar')}<span>${esc(t('conn.settingsButton'))}</span></button>
    </div>

    <div class="sheet-section">
      <h3>${icon('monitor', { size: 20 })}${esc(t('display.title'))}</h3>
      <p class="help">${esc(t('display.help'))}</p>
      <button class="btn btn-secondary btn-block" type="button" data-action="you-display" style="margin-top:.7rem">${icon('monitor')}<span>${esc(t('display.start'))}</span></button>
    </div>

    ${server ? `<div class="sheet-section">
      <h3>${icon('refresh', { size: 20 })}${esc(t('you.device'))}</h3>
      <p class="help">${esc(t('you.deviceHelp'))}</p>
      ${me.inviteCode
        ? `<div class="code-box"><div class="code">${esc(me.inviteCode)}</div></div>`
        : manager ? `<button class="btn btn-secondary btn-block" type="button" data-action="you-code" style="margin-top:.7rem">${icon('eye')}<span>${esc(t('you.device'))}</span></button>` : ''}
    </div>` : ''}

    <div class="sheet-section">
      <h3>${icon('lock', { size: 20 })}${esc(t('you.privacy'))}</h3>
      <p class="help">${esc(t('you.privacyText'))}</p>
      ${manager ? `<div class="sheet-actions">
        <button class="btn btn-secondary btn-block" type="button" data-action="you-export">${icon('download')}<span>${esc(t('you.export'))}</span></button>
        <button class="btn btn-ghost-danger btn-block" type="button" data-action="you-delete">${icon('trash')}<span>${esc(t('you.delete'))}</span></button>
      </div>` : ''}
    </div>

    <div class="sheet-section">
      <button class="btn btn-secondary btn-block" type="button" data-action="you-signout">${icon('log-out')}<span>${esc(server ? t('you.signOut') : t('you.startOver'))}</span></button>
      <p class="help" style="margin-top:.9rem">${esc(server ? t('you.modeServer') : t('you.modeLocal'))} ${esc(store.ai ? t('you.aiOn') : t('you.aiOff'))}</p>
    </div>`;
}

function confirmView(titleKey, textKey, yesKey, action) {
  return `
    <h2 id="sheet-title" class="sheet-title">${esc(t(titleKey))}</h2>
    <p class="sheet-sub">${esc(t(textKey))}</p>
    <div class="sheet-actions">
      <button class="btn btn-danger btn-lg btn-block" type="button" data-action="${action}">${esc(t(yesKey))}</button>
      <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="you-back">${esc(t('cancel'))}</button>
    </div>`;
}

async function leaveFamily(message) {
  store.data = null;
  sheet.close();
  go('/welcome', { replace: true });
  if (message) toast(message);
}

export function openYouSheet() {
  if (!store.me) return;
  if (pushState() === 'ok') {
    isSubscribed().then((on) => {
      if (on !== pushOn) {
        pushOn = on;
        if (sheet.isOpen) sheet.update(view());
      }
    });
  }
  const actions = {
    'push-on': async () => {
      const ok = await attempt(enablePush);
      if (ok) {
        pushOn = true;
        toast(t('push.active'));
      } else if (ok === false) {
        toast(t('push.failed'));
      }
      sheet.update(view());
    },
    'push-off': async () => {
      await disablePush();
      pushOn = false;
      sheet.update(view());
    },
    'push-test': async () => {
      const res = await attempt(() => store.repo.pushTest());
      if (res) toast(t('push.testSent'));
    },
    'feed-create': async () => {
      const res = await attempt(() => store.repo.feedToken(false));
      if (!res) return;
      await attempt(() => store.apply(store.repo.load().then((snapshot) => ({ snapshot }))));
      sheet.update(view());
    },
    'feed-new': async () => {
      const res = await attempt(() => store.repo.feedToken(true));
      if (!res) return;
      await attempt(() => store.apply(store.repo.load().then((snapshot) => ({ snapshot }))));
      sheet.update(view());
    },
    'feed-copy': async (el) => {
      if (await copyText(el.dataset.url)) toast(t('feed.copied'));
    },
    'you-lang': (el) => {
      setLanguage(el.value);
      store.setPrefs({ lang: el.value });
      // Parents set the language notifications are written in, for the whole family.
      if (store.mode === 'server' && store.isManager() && store.household?.language !== el.value) {
        attempt(() => store.apply(store.repo.updateHousehold({ language: el.value })));
      }
      refresh();
      sheet.update(view());
    },
    'you-theme': (el) => {
      store.setPrefs({ theme: el.dataset.theme });
      applyTheme(el.dataset.theme);
      sheet.update(view());
    },
    'you-phone': async (form) => {
      const phone = String(new FormData(form).get('phone') || '').trim();
      const ok = await attempt(() => store.apply(store.repo.updateMe({ phone })));
      if (ok) {
        toast(t(phone ? 'phone.saved' : 'phone.removed'));
        sheet.update(view());
      }
    },
    'you-connect': () => {
      sheet.close();
      go('/connect');
    },
    'you-display': () => {
      sheet.close();
      go('/display');
    },
    'you-size': (el) => {
      const size = el.dataset.size;
      store.setPrefs({ textSize: size });
      document.documentElement.dataset.text = size;
      sheet.update(view());
    },
    'you-checkin': async (form) => {
      const checkinTime = String(new FormData(form).get('checkinTime') || '');
      const ok = await attempt(() => store.apply(store.repo.updateHousehold({ checkinTime })));
      if (ok) { toast(t('you.saved')); refresh(); }
    },
    'you-family': async (form) => {
      const name = String(new FormData(form).get('name') || '');
      const ok = await attempt(() => store.apply(store.repo.updateHousehold({ name })));
      if (ok) { toast(t('you.saved')); refresh(); sheet.update(view()); }
    },
    'you-code': async () => {
      const ok = await attempt(() => store.apply(store.repo.inviteMember(store.me.id)));
      if (ok) sheet.update(view());
    },
    'you-export': async () => {
      const data = await attempt(() => store.repo.exportAll());
      if (!data) return;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'daymate-family.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    'you-delete': () => sheet.update(confirmView('you.delete', 'you.deleteConfirm', 'you.deleteYes', 'you-delete-yes')),
    'you-delete-yes': async () => {
      const ok = await attempt(() => store.repo.deleteAll());
      if (ok) leaveFamily(t('you.deleted'));
    },
    'you-signout': async () => {
      if (store.mode === 'server') {
        await attempt(() => store.repo.signOut());
        leaveFamily();
      } else {
        sheet.update(confirmView('you.startOver', 'you.startOverConfirm', 'you.startOverYes', 'you-startover-yes'));
      }
    },
    'you-startover-yes': async () => {
      await store.repo.signOut();
      leaveFamily();
    },
    'you-back': () => sheet.update(view()),
  };
  sheet.open({ html: view(), actions });
}
