// "Add a person" and "Invite someone" sheets.

import { store } from '../store.js';
import { t } from '../i18n.js';
import { icon } from './icons.js';
import { esc, avatar } from './html.js';
import { sheet, toast } from './overlay.js';
import { attempt } from '../app.js';
import { ROLES, ACCESS, defaultAccess } from '../core/family.js';

const ACCESS_ICONS = { everything: 'home', helper: 'car', own: 'user' };

function roleChips(selected, roles = ROLES) {
  return roles.map((r) => `<label class="chip"><input type="radio" name="role" value="${r}"${r === selected ? ' checked' : ''}><span>${esc(t(`role.${r}`))}</span></label>`).join('');
}

export function accessOptions(selected) {
  return `<div class="access-options">${ACCESS.map((a) => `
    <label class="access-option">
      <input type="radio" name="access" value="${a}"${a === selected ? ' checked' : ''}>
      <span><span class="icon-wrap">${icon(ACCESS_ICONS[a])}</span><strong>${esc(t(`access.${a}`))}</strong><small>${esc(t(`access.${a}.desc`))}</small></span>
    </label>`).join('')}</div>`;
}

/**
 * Add a family member profile (no login). onSubmit({ name, role }) does the
 * saving, so Setup can keep people in a draft list and Family can save them.
 */
export function openAddPersonSheet({ onSubmit, defaultRole = 'child' }) {
  sheet.open({
    html: `
      <h2 id="sheet-title" class="sheet-title">${esc(t('person.addTitle'))}</h2>
      <p class="sheet-sub">${esc(t('person.addSub'))}</p>
      <form data-submit="person-save" novalidate>
        <div class="field">
          <label class="label" for="p-name">${esc(t('person.name'))}</label>
          <input class="input" id="p-name" name="name" maxlength="40" autocomplete="off" placeholder="${esc(t('person.namePlaceholder'))}" autofocus>
        </div>
        <fieldset class="field"><legend class="label">${esc(t('person.who'))}</legend><div class="chips">${roleChips(defaultRole)}</div></fieldset>
        <p class="form-error" role="alert"></p>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('user-plus')}<span>${esc(t('person.add'))}</span></button>
      </form>`,
    actions: {
      'person-save': async (form) => {
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        if (!name) {
          form.querySelector('.form-error').textContent = t('person.needName');
          return;
        }
        const ok = await onSubmit({ name, role: String(fd.get('role') || defaultRole) });
        if (ok !== false) sheet.close();
      },
    },
  });
}

function inviteLink(code) {
  return `${location.origin}${location.pathname}#/join/${code}`;
}

function shareView(member) {
  const code = member.inviteCode;
  const message = t('inviteSheet.message', { link: inviteLink(code), code });
  const contact = member.contact || '';
  const isEmail = contact.includes('@');
  const phone = !isEmail ? contact.replace(/[^\d+]/g, '') : '';
  const sms = `sms:${phone}?&body=${encodeURIComponent(message)}`;
  const mail = `mailto:${isEmail ? encodeURIComponent(contact) : ''}?subject=${encodeURIComponent(t('inviteSheet.subject'))}&body=${encodeURIComponent(message)}`;
  return `
    <div class="person-hero" style="margin-top:0">${avatar(member, 'lg')}
      <h2 id="sheet-title" class="sheet-title" style="margin:0">${esc(t('inviteSheet.readyTitle', { name: member.name }))}</h2>
    </div>
    <p class="sheet-sub">${esc(t('inviteSheet.readyText'))}</p>
    <div class="code-box"><div class="code">${esc(code)}</div></div>
    ${store.mode === 'local' ? `<p class="note">${icon('info')}<span>${esc(t('inviteSheet.localNote'))}</span></p>` : ''}
    <div class="sheet-actions">
      <a class="btn btn-primary btn-lg btn-block" href="${esc(sms)}">${icon('message')}<span>${esc(t('inviteSheet.text'))}</span></a>
      <a class="btn btn-secondary btn-lg btn-block" href="${esc(mail)}">${icon('mail')}<span>${esc(t('inviteSheet.email'))}</span></a>
      <button class="btn btn-ghost btn-block" type="button" data-action="invite-copy" data-text="${esc(message)}">${icon('copy')}<span>${esc(t('inviteSheet.copy'))}</span></button>
    </div>`;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

/**
 * Invite a person to use Daymate with their own login.
 * memberId: invite someone already in the family; otherwise invite someone new.
 */
export function openInviteSheet({ memberId = null, onDone = () => {} } = {}) {
  const existing = memberId ? store.member(memberId) : null;
  const actions = {
    'invite-copy': async (el) => {
      if (await copyText(el.dataset.text)) toast(t('inviteSheet.copied'));
    },
    'invite-create': async (form) => {
      const fd = new FormData(form);
      const access = String(fd.get('access') || 'helper');
      const contact = String(fd.get('contact') || '').trim();
      let id = memberId;
      const ok = await attempt(async () => {
        if (existing) {
          await store.apply(store.repo.updateMember(existing.id, { access, contact }));
          await store.apply(store.repo.inviteMember(existing.id));
        } else {
          const name = String(fd.get('name') || '').trim();
          if (!name) {
            form.querySelector('.form-error').textContent = t('person.needName');
            return false;
          }
          const res = await store.apply(store.repo.addMember({ name, role: String(fd.get('role') || 'other'), access, contact, invite: true }));
          id = res.memberId;
        }
        return true;
      });
      if (!ok) return;
      onDone();
      sheet.update(shareView(store.member(id)));
    },
  };

  if (existing?.inviteCode) {
    sheet.open({ html: shareView(existing), actions });
    return;
  }

  const role = existing?.role || 'grandparent';
  sheet.open({
    html: `
      <h2 id="sheet-title" class="sheet-title">${esc(existing ? t('inviteSheet.title', { name: existing.name }) : t('inviteSheet.titleNew'))}</h2>
      <form data-submit="invite-create" novalidate>
        ${existing ? '' : `
          <div class="field">
            <label class="label" for="i-name">${esc(t('person.name'))}</label>
            <input class="input" id="i-name" name="name" maxlength="40" autocomplete="off" placeholder="${esc(t('person.namePlaceholder'))}" autofocus>
          </div>
          <fieldset class="field"><legend class="label">${esc(t('person.who'))}</legend>
            <div class="chips">${roleChips(role, ['parent', 'grandparent', 'caregiver', 'other'])}</div>
          </fieldset>`}
        <fieldset class="field"><legend class="label">${esc(t('inviteSheet.see'))}</legend>${accessOptions(existing?.access || defaultAccess(role))}</fieldset>
        <div class="field">
          <label class="label" for="i-contact">${esc(t('inviteSheet.contact'))} <span class="muted">(${esc(t('optional'))})</span></label>
          <input class="input" id="i-contact" name="contact" maxlength="120" autocomplete="off" inputmode="email" value="${esc(existing?.contact || '')}">
        </div>
        <p class="form-error" role="alert"></p>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('send')}<span>${esc(t('inviteSheet.create'))}</span></button>
      </form>`,
    actions,
  });
}
