// Shown when this device normally uses the server but can't reach it.

import { store } from '../store.js';
import { t } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, logoMark } from '../ui/html.js';
import { go } from '../app.js';

export function render() {
  return `
    <div class="center-stage">
      ${logoMark(64)}
      <h1 class="display" style="font-size:1.9rem">${esc(t('offline.title'))}</h1>
      <p class="lead">${esc(t('offline.text'))}</p>
      <button class="btn btn-primary btn-lg" type="button" data-action="retry">${icon('refresh')}<span>${esc(t('retry'))}</span></button>
    </div>`;
}

export const actions = {
  retry: async () => {
    await store.reload();
    go(store.data ? '/today' : '/welcome', { replace: true });
  },
};
