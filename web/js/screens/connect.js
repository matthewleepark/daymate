// "Bring in what you already use": #/connect
//
// A web app can't see which apps are on a phone or open their data. So this
// screen does the next best thing, honestly:
//   1. It guesses the kind of phone (an iPhone usually means Apple Calendar)
//      and puts the likely calendar first, while saying it is only a guess.
//   2. For every source it first asks permission in plain words: what Daymate
//      will read, what it will never do.
//   3. Then the provider's own way in: Google's sign-in screen (when the
//      server has Google sign-in on), or a private calendar link (works for
//      Google, Apple iCloud, Outlook, schools and teams with no setup), or a
//      calendar file.
// What it finds becomes suggestions on Today. Nothing is added without a yes.

import { store } from '../store.js';
import { t, tn, fmtTime } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, pageHeader } from '../ui/html.js';
import { sheet, toast } from '../ui/overlay.js';
import { attempt, refresh, go, errorText } from '../app.js';
import { suggestionRow, openSuggestionsSheet } from '../ui/suggestions.js';

let banner = null; // { kind, found } or { error } after coming back from Google

export function enter(_params, query = {}) {
  banner = null;
  if (query.connected) banner = { kind: query.connected, found: Number(query.found || 0) };
  else if (query.error) banner = { error: query.error };
}

/** A guess from the browser. Daymate can't see installed apps; it says so. */
function phoneKind() {
  const ua = navigator.userAgent || '';
  if (/iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh/.test(ua)) return 'mac';
  if (/Windows/.test(ua)) return 'windows';
  return 'other';
}

// Each source: how you connect it, and how it looks.
const SOURCES = {
  google: { icon: 'calendar', tone: 'tone-sky', provider: 'google' },
  apple: { icon: 'calendar', tone: 'tone-rose', provider: 'apple' },
  outlook: { icon: 'calendar', tone: 'tone-lilac', provider: 'outlook' },
  gmail: { icon: 'mail', tone: 'tone-sand', provider: 'google' },
  school: { icon: 'school', tone: 'tone-sage', provider: 'school' },
  file: { icon: 'file', tone: 'tone-sand', provider: 'other' },
};

function order(kind) {
  if (kind === 'ios' || kind === 'mac') return ['apple', 'google', 'outlook', 'gmail', 'school', 'file'];
  if (kind === 'windows') return ['outlook', 'google', 'apple', 'gmail', 'school', 'file'];
  return ['google', 'outlook', 'apple', 'gmail', 'school', 'file'];
}

const server = () => store.mode === 'server';

function connectedTo(key) {
  return store.connections.filter((c) => {
    if (key === 'gmail') return c.kind === 'gmail';
    if (key === 'google') return c.kind === 'google-calendar' || (c.kind === 'ics' && c.provider === 'google');
    if (key === 'file') return c.kind === 'file';
    return c.kind === 'ics' && c.provider === (key === 'school' ? 'school' : key);
  });
}

function sourceCard(key, { suggested = false } = {}) {
  const src = SOURCES[key];
  const on = connectedTo(key);
  const unavailable = !server() && key !== 'file' ? t('conn.needsServer') : key === 'gmail' && !store.googleSignIn ? t('conn.gmailOff') : '';
  return `<button class="source${on.length ? ' is-on' : ''}${suggested ? ' is-suggested' : ''}" type="button" data-action="conn-open" data-source="${key}">
    <span class="tile-icon ${src.tone}">${icon(src.icon)}</span>
    <span class="source-text">
      ${suggested ? `<span class="tag tag-soft">${esc(t('conn.likely'))}</span>` : ''}
      <strong>${esc(t(`conn.src.${key}`))}</strong>
      <small>${esc(on.length ? t('conn.connectedN', { n: on.length }) : unavailable || t(`conn.src.${key}.how`))}</small>
    </span>
    ${on.length ? `<span class="source-check">${icon('check', { size: 18 })}</span>` : `<span class="go">${icon('chevron-right', { cls: 'flip-rtl' })}</span>`}
  </button>`;
}

function ago(iso) {
  if (!iso) return '';
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return t('conn.justNow');
  if (mins < 60) return t('conn.minutesAgo', { n: mins });
  const d = new Date(iso);
  return fmtTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
}

function connectionRow(c) {
  const kindKey = c.kind === 'gmail' ? 'gmail' : c.kind === 'file' ? 'file' : c.kind === 'google-calendar' ? 'google' : c.provider === 'school' || c.provider === 'other' ? 'school' : c.provider;
  const src = SOURCES[kindKey] || SOURCES.school;
  const status = c.status === 'error'
    ? `<span class="conn-error">${icon('alert', { size: 16 })}${esc(t(`conn.err.${c.lastError}`) === `conn.err.${c.lastError}` ? t('conn.err.generic') : t(`conn.err.${c.lastError}`))}</span>`
    : `<span>${esc([c.kind === 'file' ? t('conn.imported') : t('conn.checked', { when: ago(c.lastSyncAt) }), tn('conn.events', c.eventCount || 0)].join(' · '))}</span>`;
  return `<li class="conn-row">
    <span class="tile-icon ${src.tone}">${icon(src.icon)}</span>
    <span class="conn-text"><strong>${esc(c.label)}</strong>${c.account ? `<small>${esc(c.account)}</small>` : ''}<small>${status}</small></span>
    <span class="conn-actions">
      ${c.kind !== 'file' ? `<button class="icon-button" type="button" data-action="conn-sync" data-id="${esc(c.id)}" aria-label="${esc(t('conn.checkNow', { name: c.label }))}">${icon('refresh', { size: 20 })}</button>` : ''}
      <button class="icon-button" type="button" data-action="conn-remove" data-id="${esc(c.id)}" aria-label="${esc(t('conn.remove', { name: c.label }))}">${icon('trash', { size: 20 })}</button>
    </span>
  </li>`;
}

function bannerHtml() {
  if (!banner) return '';
  if (banner.error) {
    const key = `conn.err.${banner.error}`;
    return `<p class="form-error" role="alert">${esc(t(key) === key ? t('conn.err.generic') : t(key))}</p>`;
  }
  return `<p class="conn-banner" role="status">${icon('check-circle')}<span>${esc(t(banner.kind === 'gmail' ? 'conn.doneGmail' : 'conn.doneCalendar', { n: banner.found }))}</span></p>`;
}

export function render() {
  const kind = phoneKind();
  const keys = order(kind);
  const likely = kind === 'ios' || kind === 'mac' ? 'apple' : kind === 'android' ? 'google' : kind === 'windows' ? 'outlook' : null;
  const list = store.suggestions;
  return `<div class="page page-mid">
    <a class="back-link" href="#/today">${icon('arrow-left')}<span>${esc(t('nav.today'))}</span></a>
    ${pageHeader({ eyebrow: t('conn.eyebrow'), title: t('conn.title'), sub: t('conn.sub') })}
    ${bannerHtml()}
    <div class="phone-guess">
      <span class="tile-icon tone-sage">${icon('smartphone')}</span>
      <p><strong>${esc(t(`conn.phone.${kind}`))}</strong><span>${esc(t('conn.phoneHonest'))}</span></p>
    </div>
    <div class="sources">${keys.map((k) => sourceCard(k, { suggested: k === likely && !connectedTo(k).length })).join('')}</div>
    <div class="source source-later" aria-disabled="true">
      <span class="tile-icon tone-sage">${icon('smartphone')}</span>
      <span class="source-text"><span class="tag tag-soft">${esc(t('conn.soon'))}</span><strong>${esc(t('conn.src.device'))}</strong><small>${esc(t('conn.src.device.how'))}</small></span>
    </div>
    ${store.connections.length ? `<section class="section" aria-labelledby="conn-on">
      <div class="section-head"><h2 class="section-title" id="conn-on">${esc(t('conn.yours'))}</h2></div>
      <ul class="conn-list">${store.connections.map(connectionRow).join('')}</ul>
    </section>` : ''}
    ${list.length ? `<section class="section" aria-labelledby="conn-found">
      <div class="section-head"><h2 class="section-title" id="conn-found">${esc(t(list.length === 1 ? 'sg.titleOne' : 'sg.titleMany', { n: list.length }))}</h2>
        <button class="btn btn-sm btn-ghost" type="button" data-action="sg-review">${esc(t('sg.review'))}</button></div>
      <ul class="sg-list">${list.slice(0, 5).map((sg) => suggestionRow(sg)).join('')}</ul>
    </section>` : ''}
    <p class="privacy-line">${icon('shield', { size: 18 })}<span>${esc(t('conn.privacy'))}</span></p>
  </div>`;
}

// ---------- the permission sheet and the ways in ----------

function permissionView(key) {
  const isMail = key === 'gmail';
  const isFile = key === 'file';
  const name = t(`conn.src.${key}`);
  const will = isMail ? ['conn.will.mail1', 'conn.will.mail2', 'conn.will.suggest'] : isFile ? ['conn.will.file', 'conn.will.suggest'] : ['conn.will.read', 'conn.will.suggest', 'conn.will.check'];
  const wont = isMail ? ['conn.wont.send', 'conn.wont.change', 'conn.wont.share', 'conn.wont.ads'] : ['conn.wont.change', 'conn.wont.share', 'conn.wont.ads'];
  return `<div class="perm-head"><span class="tile-icon ${SOURCES[key].tone}">${icon(SOURCES[key].icon)}</span><span class="perm-lock">${icon('shield', { size: 18 })}</span></div>
    <h2 id="sheet-title" class="sheet-title">${esc(t(isFile ? 'conn.permFile' : 'conn.permTitle', { name }))}</h2>
    <div class="perm-lists">
      <div><h3>${esc(t('conn.willTitle'))}</h3><ul class="perm-list is-will">${will.map((k) => `<li>${icon('check', { size: 18 })}<span>${esc(t(k, { name }))}</span></li>`).join('')}</ul></div>
      <div><h3>${esc(t('conn.wontTitle'))}</h3><ul class="perm-list is-wont">${wont.map((k) => `<li>${icon('x', { size: 18 })}<span>${esc(t(k, { name }))}</span></li>`).join('')}</ul></div>
    </div>
    <p class="help">${esc(t('conn.stopAnytime'))}</p>
    <div class="sheet-actions">
      <button class="btn btn-primary btn-lg btn-block" type="button" data-action="conn-allow" data-source="${key}">${icon('check')}<span>${esc(t('conn.allow'))}</span></button>
      <button class="btn btn-ghost btn-block" type="button" data-action="close-sheet">${esc(t('conn.notNow'))}</button>
    </div>`;
}

function linkView(key, { error = '', busy = false } = {}) {
  const steps = [1, 2, 3, 4].map((n) => `conn.steps.${key}.${n}`).filter((k) => t(k) !== k);
  return `<button class="back-link" type="button" data-action="conn-back" data-source="${key}">${icon('arrow-left')}<span>${esc(t('back'))}</span></button>
    <h2 id="sheet-title" class="sheet-title">${esc(t('conn.linkTitle', { name: t(`conn.src.${key}`) }))}</h2>
    <ol class="steps-list">${steps.map((k) => `<li>${esc(t(k))}</li>`).join('')}</ol>
    ${key === 'apple' ? `<p class="note">${icon('info')}<span>${esc(t('conn.appleNote'))}</span></p>` : ''}
    <form data-submit="conn-link" data-source="${key}" novalidate style="margin-top:1rem">
      <div class="field">
        <label class="label" for="conn-url">${esc(t('conn.pasteLabel'))}</label>
        <input class="input" id="conn-url" name="url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://… or webcal://…" required>
      </div>
      <div class="field">
        <label class="label" for="conn-label">${esc(t('conn.nameLabel'))} <span class="muted">(${esc(t('optional'))})</span></label>
        <input class="input" id="conn-label" name="label" maxlength="60" placeholder="${esc(t(`conn.namePh.${key}`) === `conn.namePh.${key}` ? t('conn.namePh.school') : t(`conn.namePh.${key}`))}">
      </div>
      ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ''}
      <button class="btn btn-primary btn-lg btn-block" type="submit"${busy ? ' disabled' : ''}>${busy ? `<span class="dots small" aria-hidden="true"><span></span><span></span><span></span></span><span>${esc(t('conn.checking'))}</span>` : `${icon('link')}<span>${esc(t('conn.connect'))}</span>`}</button>
    </form>`;
}

function fileView(error = '') {
  return `<button class="back-link" type="button" data-action="conn-back" data-source="file">${icon('arrow-left')}<span>${esc(t('back'))}</span></button>
    <h2 id="sheet-title" class="sheet-title">${esc(t('conn.fileTitle'))}</h2>
    <p class="sheet-sub">${esc(t('conn.fileHelp'))}</p>
    <input class="visually-hidden" type="file" id="conn-file" accept=".ics,text/calendar" data-change="conn-file">
    <label class="btn btn-primary btn-lg btn-block" for="conn-file">${icon('file')}<span>${esc(t('conn.fileChoose'))}</span></label>
    ${error ? `<p class="form-error" role="alert" style="margin-top:1rem">${esc(error)}</p>` : ''}`;
}

function resultView(added) {
  return `<div class="done-stage" style="padding-block:1rem .5rem">
      <div class="done-mark">${icon('check')}</div>
      <h2 id="sheet-title" class="sheet-title" style="padding:0">${esc(t('conn.connectedTitle'))}</h2>
      <p class="lead">${esc(added ? t(added === 1 ? 'conn.foundOne' : 'conn.foundMany', { n: added }) : t('conn.foundNone'))}</p>
    </div>
    <div class="sheet-actions">
      ${added ? `<button class="btn btn-primary btn-lg btn-block" type="button" data-action="conn-review">${icon('sparkle')}<span>${esc(t('sg.review'))}</span></button>` : ''}
      <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="close-sheet">${esc(t('done'))}</button>
    </div>`;
}

function errorFor(err) {
  const key = `conn.err.${err?.code}`;
  return t(key) === key ? errorText(err) : t(key);
}

function openSource(key) {
  if (!server() && key !== 'file') {
    toast(t('conn.needsServer'));
    return;
  }
  if (key === 'gmail' && !store.googleSignIn) {
    sheet.open({ html: `<h2 id="sheet-title" class="sheet-title">${esc(t('conn.src.gmail'))}</h2><p class="sheet-sub">${esc(t('conn.gmailOffLong'))}</p>
      <div class="sheet-actions"><button class="btn btn-secondary btn-lg btn-block" type="button" data-action="close-sheet">${esc(t('done'))}</button></div>` });
    return;
  }
  const actions = {
    'conn-allow': () => {
      // Google's own permission screen when sign-in is on; otherwise the private link.
      if (key === 'gmail' || (key === 'google' && store.googleSignIn)) {
        location.href = `./api/connect/google/start?kind=${key === 'gmail' ? 'gmail' : 'google-calendar'}`;
        return;
      }
      sheet.update(key === 'file' ? fileView() : linkView(key), actions);
    },
    'conn-back': () => sheet.update(permissionView(key), actions),
    'conn-link': async (form) => {
      const fd = new FormData(form);
      const url = String(fd.get('url') || '').trim();
      const label = String(fd.get('label') || '').trim();
      if (!url) return sheet.update(linkView(key, { error: t('conn.err.bad_url') }), actions);
      sheet.update(linkView(key, { busy: true }), actions);
      try {
        const res = await store.apply(store.repo.connectIcs({ url, label, provider: SOURCES[key].provider }));
        refresh();
        sheet.update(resultView(res.added || 0), actions);
      } catch (err) {
        sheet.update(linkView(key, { error: errorFor(err) }), actions);
        const box = document.getElementById('conn-url');
        if (box) box.value = url;
      }
    },
    'conn-file': async (input) => {
      const file = input.files && input.files[0];
      if (!file) return;
      if (file.size > 3_000_000) return sheet.update(fileView(t('conn.err.calendar_too_large')), actions);
      try {
        const res = await store.apply(store.repo.importCalendarFile(await file.text(), '', file.name.replace(/\.ics$/i, '')));
        refresh();
        sheet.update(resultView(res.added || 0), actions);
      } catch (err) {
        sheet.update(fileView(errorFor(err)), actions);
      }
    },
    'conn-review': () => openSuggestionsSheet(),
  };
  sheet.open({ html: permissionView(key), actions });
}

export const actions = {
  'conn-open': (el) => openSource(el.dataset.source),
  'conn-sync': async (el) => {
    el.disabled = true;
    const res = await attempt(() => store.apply(store.repo.syncConnection(el.dataset.id)));
    refresh();
    if (res) toast(res.error ? t('conn.err.generic') : res.added ? t(res.added === 1 ? 'conn.foundOne' : 'conn.foundMany', { n: res.added }) : t('conn.foundNone'));
  },
  'conn-remove': (el) => {
    const c = store.connections.find((x) => x.id === el.dataset.id);
    if (!c) return;
    sheet.open({
      html: `<h2 id="sheet-title" class="sheet-title">${esc(t('conn.removeTitle', { name: c.label }))}</h2>
        <p class="sheet-sub">${esc(t('conn.removeText'))}</p>
        <div class="sheet-actions">
          <button class="btn btn-danger btn-lg btn-block" type="button" data-action="conn-remove-yes">${esc(t('conn.removeYes'))}</button>
          <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="close-sheet">${esc(t('cancel'))}</button>
        </div>`,
      actions: {
        'conn-remove-yes': async () => {
          const ok = await attempt(() => store.apply(store.repo.removeConnection(c.id)));
          if (!ok) return;
          sheet.close();
          refresh();
          toast(t('conn.removed'));
        },
      },
    });
  },
};

export { go };
