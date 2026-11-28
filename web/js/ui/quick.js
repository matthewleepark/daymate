// Quick add: press and hold the Add button (or right-click it on a computer)
// to jump straight to speaking, a photo, typing, or pasting what you copied.
//
// A tap on Add still opens the Add screen as before; the long press is a
// shortcut for people who use the app every day.

import { t } from '../i18n.js';
import { icon } from './icons.js';
import { esc } from './html.js';

const HOLD_MS = 450;
let menu = null;
let onPick = null;
let lastFocus = null;

export function canPaste() {
  return Boolean(navigator.clipboard && typeof navigator.clipboard.readText === 'function');
}

function options() {
  const list = [
    ['speak', 'mic', 'tone-sage', t('quick.speak')],
    ['photo', 'camera', 'tone-sky', t('quick.photo')],
    ['type', 'edit', 'tone-sand', t('quick.type')],
  ];
  if (canPaste()) list.push(['paste', 'clipboard', 'tone-lilac', t('quick.paste')]);
  return list;
}

export function openQuickMenu(anchor) {
  closeQuickMenu();
  lastFocus = document.activeElement;
  menu = document.createElement('div');
  menu.className = 'quick-menu';
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-modal', 'true');
  menu.setAttribute('aria-label', t('quick.title'));
  menu.innerHTML = `
    <button class="quick-backdrop" type="button" data-quick="close" aria-label="${esc(t('close'))}"></button>
    <div class="quick-panel">
      <p class="quick-title">${esc(t('quick.title'))}</p>
      <div class="quick-grid">
        ${options().map(([key, ic, tone, label], i) => `
          <button class="quick-option" type="button" data-quick="${key}" style="--i:${i}">
            <span class="tile-icon ${tone}">${icon(ic)}</span><span>${esc(label)}</span>
          </button>`).join('')}
      </div>
    </div>`;
  // Sit just above the button (phone tab bar), or just below it (computer sidebar).
  const rect = anchor?.getBoundingClientRect();
  if (rect) {
    menu.style.setProperty('--anchor-x', `${rect.left + rect.width / 2}px`);
    if (rect.top < window.innerHeight / 2) {
      menu.classList.add('below');
      menu.style.setProperty('--anchor-top', `${rect.bottom + 12}px`);
    } else {
      menu.style.setProperty('--anchor-bottom', `${window.innerHeight - rect.top + 12}px`);
    }
  }
  document.body.appendChild(menu);
  requestAnimationFrame(() => menu?.classList.add('open'));
  menu.querySelector('.quick-option')?.focus({ preventScroll: true });
  menu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-quick]');
    if (!btn) return;
    const key = btn.dataset.quick;
    closeQuickMenu();
    if (key !== 'close') onPick?.(key);
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeQuickMenu();
  });
}

export function closeQuickMenu() {
  if (!menu) return;
  menu.remove();
  menu = null;
  lastFocus?.focus?.({ preventScroll: true });
}

/** Watch the Add buttons for a long press. pick(key) gets 'speak' | 'photo' | 'type' | 'paste'. */
export function initQuickAdd(pick) {
  onPick = pick;
  let timer = null;
  let fired = false;
  let start = null;

  document.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('.tab-add, .side-add');
    if (!btn || e.button !== 0) return;
    fired = false;
    start = { x: e.clientX, y: e.clientY };
    clearTimeout(timer);
    timer = setTimeout(() => {
      fired = true;
      try {
        navigator.vibrate?.(15);
      } catch {
        // no vibration on this device
      }
      openQuickMenu(btn);
    }, HOLD_MS);
  });
  const cancel = () => clearTimeout(timer);
  document.addEventListener('pointerup', cancel);
  document.addEventListener('pointercancel', cancel);
  document.addEventListener('pointermove', (e) => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel();
  });
  // The long press must not also follow the link.
  document.addEventListener('click', (e) => {
    if (fired && e.target.closest('.tab-add, .side-add')) {
      e.preventDefault();
      e.stopPropagation();
      fired = false;
    }
  }, true);
  document.addEventListener('contextmenu', (e) => {
    const btn = e.target.closest('.tab-add, .side-add');
    if (!btn) return;
    e.preventDefault();
    openQuickMenu(btn);
  });
}
