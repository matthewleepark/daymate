// Opening an invite link: #/join/K7QP-2M4X

import { store } from '../store.js';
import { t } from '../i18n.js';
import { esc, logoMark } from '../ui/html.js';
import { go, refresh, errorText } from '../app.js';

let state = { status: 'joining', message: '' };

export function enter(params) {
  state = { status: 'joining', message: '' };
  if (store.mode === 'local') {
    state = { status: 'error', message: t('signin.local') };
    return;
  }
  // Already signed in as someone? Ask before switching accounts.
  if (store.data && !params.confirmed) {
    state = { status: 'switch', message: t('signin.switch', { name: store.me?.name || '' }), code: params.code };
    return;
  }
  store.repo.join(params.code)
    .then((res) => {
      store.data = res.snapshot;
      go('/today', { replace: true });
    })
    .catch((err) => {
      state = { status: 'error', message: err.code === 'too_many_tries' ? t('signin.tooMany') : errorText(err) };
      refresh();
    });
}

export function render() {
  return `
    <div class="center-stage">
      ${logoMark(64)}
      <h1 class="display" style="font-size:1.9rem">${esc(state.status === 'joining' ? t('signin.joining') : t('signin.title'))}</h1>
      ${state.status === 'joining'
        ? '<div class="dots" aria-hidden="true"><span></span><span></span><span></span></div>'
        : state.status === 'switch'
          ? `<p class="lead">${esc(state.message)}</p>
             <button class="btn btn-primary btn-lg" type="button" data-action="switch">${esc(t('signin.switchYes'))}</button>
             <a class="btn btn-secondary btn-lg" href="#/today">${esc(t('cancel'))}</a>`
          : `<p class="lead">${esc(state.message)}</p><a class="btn btn-primary btn-lg" href="#/welcome">${esc(t('back'))}</a>`}
    </div>`;
}

export const actions = {
  switch: () => {
    const code = state.code;
    state = { status: 'joining', message: '' };
    refresh();
    store.repo.join(code)
      .then((res) => {
        store.data = res.snapshot;
        go('/today', { replace: true });
      })
      .catch((err) => {
        state = { status: 'error', message: errorText(err) };
        refresh();
      });
  },
};
