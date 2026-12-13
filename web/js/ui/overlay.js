// Bottom sheets (a <dialog>) and toasts.

import { t } from '../i18n.js';
import { icon } from './icons.js';
import { esc } from './html.js';

const dialog = () => document.getElementById('sheet');

export const sheet = {
  actions: null,
  onClose: null,

  /** Open a sheet. actions: { name: (el, event) => ... } for data-action buttons inside it. */
  open({ html, actions = {}, onClose = null }) {
    const d = dialog();
    this.actions = actions;
    this.onClose = onClose;
    d.innerHTML = `<div class="sheet-inner"><button class="icon-button sheet-close" type="button" data-action="close-sheet" aria-label="${esc(t('close'))}">${icon('x')}</button><div class="sheet-body">${html}</div></div>`;
    if (!d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else {
        d.setAttribute('open', '');
        d.classList.add('no-dialog');
      }
    }
    d.scrollTop = 0;
    const auto = d.querySelector('[autofocus]');
    if (auto) setTimeout(() => auto.focus(), 60);
  },

  /** Replace the content but keep the sheet open. */
  update(html, actions) {
    const body = dialog().querySelector('.sheet-body');
    if (!body) return;
    if (actions) this.actions = actions;
    body.innerHTML = html;
    dialog().scrollTop = 0;
    const auto = body.querySelector('[autofocus]');
    if (auto) setTimeout(() => auto.focus(), 60);
  },

  close() {
    const d = dialog();
    if (!d.open) return;
    if (typeof d.close === 'function' && !d.classList.contains('no-dialog')) d.close();
    else {
      d.removeAttribute('open');
      d.classList.remove('no-dialog');
      handleClosed();
    }
  },

  get isOpen() {
    return dialog().open;
  },
};

function handleClosed() {
  sheet.actions = null;
  const cb = sheet.onClose;
  sheet.onClose = null;
  if (cb) cb();
}

export function initOverlay() {
  const d = dialog();
  d.addEventListener('close', handleClosed);
  // Tapping the dim area around the sheet closes it.
  d.addEventListener('click', (e) => {
    if (e.target === d) sheet.close();
  });
}

let toastTimer;
let toastHasAction = false;

/** Called when the screen changes. An Undo stays available until it times out. */
export function clearToast() {
  if (toastHasAction) return;
  clearTimeout(toastTimer);
  hideToast();
}

export function toast(message, { action, onAction } = {}) {
  toastHasAction = Boolean(action);
  const el = document.getElementById('toast');
  el.innerHTML = `<div class="toast-inner"><span>${esc(message)}</span>${action ? `<button class="toast-action" type="button">${esc(action)}</button>` : ''}</div>`;
  if (action) {
    el.querySelector('.toast-action').addEventListener('click', () => {
      hideToast();
      onAction();
    });
  }
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 6500 : 3500);
}

function hideToast() {
  document.getElementById('toast').classList.remove('show');
}
