// Screen 2, step 2: invite another parent, a grandparent or a caregiver.

import { store } from '../store.js';
import { t } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, avatar } from '../ui/html.js';
import { openInviteSheet } from '../ui/people.js';
import { refresh } from '../app.js';

export function render() {
  const adults = store.members.filter((m) => m.id !== store.me?.id && m.role !== 'child');
  const rows = adults.map((m) => `
    <li class="people-row">${avatar(m, 'md')}
      <div class="who"><strong>${esc(m.name)}</strong><span class="muted">${esc(t(`role.${m.role}`))}</span></div>
      ${m.inviteCode
        ? `<button class="btn btn-sm btn-secondary" type="button" data-action="invite" data-id="${esc(m.id)}">${icon('check', { size: 18 })}<span>${esc(t('invite.shareAgain'))}</span></button>`
        : `<button class="btn btn-sm btn-primary" type="button" data-action="invite" data-id="${esc(m.id)}">${icon('send', { size: 18 })}<span>${esc(t('invite.button'))}</span></button>`}
    </li>`).join('');

  return `
    <div class="page setup">
      <div class="setup-head">
        <span></span>
        <span class="muted">${esc(t('setup.step', { n: 2 }))}</span>
      </div>
      <div class="steps" aria-hidden="true"><span class="on"></span><span class="on"></span></div>
      <h1 class="display">${esc(t('invite.title'))}</h1>
      <p class="lead">${esc(t('invite.sub'))}</p>

      ${rows ? `<ul class="people-list">${rows}</ul>` : `<p class="empty">${icon('users')}<span>${esc(t('invite.nobody'))}</span></p>`}
      <button class="btn btn-soft btn-block btn-lg" type="button" data-action="invite-new" style="margin-top:.9rem">${icon('user-plus')}<span>${esc(t('invite.someoneNew'))}</span></button>

      <a class="connect-link connect-link-card" href="#/connect">${icon('calendar', { size: 22 })}<span><strong>${esc(t('conn.setupTitle'))}</strong><small>${esc(t('conn.setupText'))}</small></span>${icon('chevron-right', { size: 18, cls: 'flip-rtl' })}</a>
      <div class="sticky-actions">
        <a class="btn btn-primary btn-lg btn-block" href="#/today"><span>${esc(t('invite.finish'))}</span>${icon('arrow-right', { cls: 'flip-rtl' })}</a>
      </div>
    </div>`;
}

export const actions = {
  invite: (el) => openInviteSheet({ memberId: el.dataset.id, onDone: refresh }),
  'invite-new': () => openInviteSheet({ onDone: refresh }),
};
