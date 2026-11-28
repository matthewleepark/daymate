// One person's plans: #/family/:id

import { store } from '../store.js';
import { t, relativeDay } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, avatar } from '../ui/html.js';
import { timelineRow, todoRow } from '../ui/items.js';
import { accessOptions, openInviteSheet } from '../ui/people.js';
import { sheet, toast } from '../ui/overlay.js';
import { attempt, refresh, go, today } from '../app.js';
import { addDays, compareItems, expandItems } from '../core/dates.js';
import { SCHEDULED_KINDS, TODO_KINDS, telHref } from '../core/family.js';

let personId = null;

export function enter(params) {
  personId = params.id;
}

function statusTags(m) {
  const tags = [];
  if (m.joined) tags.push(`<span class="tag tag-done">${icon('check')}${esc(t('person.joined'))}</span>`);
  else if (m.invited) tags.push(`<span class="tag tag-soft">${icon('send')}${esc(t('person.notJoined'))}</span>`);
  else tags.push(`<span class="tag tag-soft">${esc(t('person.profileOnly'))}</span>`);
  if (m.isManager) tags.push(`<span class="tag tag-soft">${icon('home')}${esc(t('person.manager'))}</span>`);
  return tags.join('');
}

export function render(params) {
  const m = store.member(params.id);
  const back = `<a class="back-link" href="#/family">${icon('arrow-left')}<span>${esc(t('nav.family'))}</span></a>`;
  if (!m) return `<div class="page">${back}<h1 class="visually-hidden">${esc(t('nav.family'))}</h1><p class="empty">${icon('info')}<span>${esc(t('person.notFound'))}</span></p></div>`;

  const td = today();
  const isMe = m.id === store.me?.id;
  const involved = (i) => i.forIds.includes(m.id) || i.responsibleId === m.id;
  const coming = expandItems(store.items, td, addDays(td, 14))
    .filter((i) => involved(i) && SCHEDULED_KINDS.includes(i.kind) && i.date)
    .sort(compareItems);
  const byDay = new Map();
  for (const i of coming) {
    if (!byDay.has(i.date)) byDay.set(i.date, []);
    byDay.get(i.date).push(i);
  }
  const todos = expandItems(store.items, addDays(td, -60), addDays(td, 60))
    .filter((i) => involved(i) && TODO_KINDS.includes(i.kind) && !i.done)
    .sort(compareItems);

  const groups = [...byDay.entries()].map(([day, items]) => `
    <div class="day-group"><h3>${esc(relativeDay(day, td, { long: true }))}</h3>
      <ol class="timeline">${items.map((i) => timelineRow(i)).join('')}</ol>
    </div>`).join('');

  const manage = store.isManager() && !isMe ? `
    <div class="manage">
      <p class="access-line">${icon('eye')}<span>${esc(t('person.canSee', { access: t(`access.${m.access}`) }))}</span></p>
      <button class="btn btn-primary btn-block" type="button" data-action="invite-person">${icon('send')}<span>${esc(m.invited ? t('person.shareInvite') : t('person.invite'))}</span></button>
      <button class="btn btn-secondary btn-block" type="button" data-action="change-access">${icon('eye')}<span>${esc(t('person.changeAccess'))}</span></button>
      <form class="inline-form" data-submit="save-phone">
        <input class="input" type="tel" name="phone" maxlength="25" inputmode="tel" value="${esc(m.phone || '')}" placeholder="${esc(t('phone.placeholder'))}" aria-label="${esc(t('phone.labelFor', { name: m.name }))}">
        <button class="btn btn-secondary" type="submit">${icon('phone', { size: 20 })}<span>${esc(t('save'))}</span></button>
      </form>
      <button class="btn btn-ghost-danger btn-block" type="button" data-action="remove-person">${icon('trash')}<span>${esc(t('person.remove'))}</span></button>
    </div>` : '';

  return `<div class="page page-wide">
    ${back}
    <div class="person-hero">${avatar(m, 'xl')}
      <div>
        <h1>${esc(m.name)}${isMe ? ` <span class="muted">(${esc(t('you'))})</span>` : ''}</h1>
        <p class="muted">${esc(t(`role.${m.role}`))}</p>
        <div class="person-status">${statusTags(m)}</div>
      </div>
    </div>
    ${m.phone && !isMe ? `<div class="contact-row" style="margin-block:-.4rem 1.2rem">
      <a class="btn btn-secondary contact-btn" href="${esc(telHref(m.phone))}">${icon('phone')}<span>${esc(t('contact.call', { name: m.name }))}</span></a>
      <a class="btn btn-ghost contact-btn" href="sms:${esc(m.phone.replace(/[^\d+]/g, ''))}">${icon('message')}<span>${esc(t('contact.text', { name: m.name }))}</span></a>
    </div>` : ''}
    <div class="person-grid">
      <section aria-labelledby="coming-title">
        <div class="section-head"><h2 class="section-title" id="coming-title">${esc(t('person.comingUp'))}</h2></div>
        ${groups || `<p class="empty">${icon('calendar')}<span>${esc(t('person.nothingComing'))}</span></p>`}
      </section>
      <section aria-labelledby="todo-title">
        <div class="section-head"><h2 class="section-title" id="todo-title">${esc(t('person.reminders'))}</h2></div>
        ${todos.length ? `<ul class="todo-list">${todos.map((i) => todoRow(i)).join('')}</ul>` : `<p class="empty">${icon('check-circle')}<span>${esc(t('person.nothingToRemember'))}</span></p>`}
        ${manage}
      </section>
    </div>
  </div>`;
}

export const actions = {
  'save-phone': async (form) => {
    const phone = String(new FormData(form).get('phone') || '').trim();
    const ok = await attempt(() => store.apply(store.repo.updateMember(personId, { phone })));
    if (ok) {
      toast(t(phone ? 'phone.saved' : 'phone.removed'));
      refresh();
    }
  },
  'invite-person': () => {
    openInviteSheet({ memberId: personId, onDone: refresh });
  },
  'change-access': () => {
    const id = personId;
    const m = store.member(id);
    sheet.open({
      html: `<h2 id="sheet-title" class="sheet-title">${esc(t('person.changeAccess'))}</h2>
        <p class="sheet-sub">${esc(m.name)}</p>
        <form data-submit="save-access">${accessOptions(m.access)}
          <button class="btn btn-primary btn-lg btn-block" type="submit" style="margin-top:1.2rem">${esc(t('save'))}</button>
        </form>`,
      actions: {
        'save-access': async (form) => {
          const access = String(new FormData(form).get('access'));
          const ok = await attempt(() => store.apply(store.repo.updateMember(id, { access })));
          if (!ok) return;
          sheet.close();
          refresh();
          toast(t('person.accessSaved'));
        },
      },
    });
  },
  'remove-person': () => {
    const id = personId;
    const m = store.member(id);
    sheet.open({
      html: `<h2 id="sheet-title" class="sheet-title">${esc(t('person.remove'))}</h2>
        <p class="sheet-sub">${esc(t('person.removeConfirm', { name: m.name }))}</p>
        <div class="sheet-actions">
          <button class="btn btn-danger btn-lg btn-block" type="button" data-action="remove-yes">${esc(t('person.removeYes'))}</button>
          <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="close-sheet">${esc(t('cancel'))}</button>
        </div>`,
      actions: {
        'remove-yes': async () => {
          const ok = await attempt(() => store.apply(store.repo.removeMember(id)));
          if (!ok) return;
          sheet.close();
          go('/family');
          toast(t('person.removed', { name: m.name }));
        },
        'close-sheet': () => sheet.close(),
      },
    });
  },
};
