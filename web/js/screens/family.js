// Screen 5: Family. Everyone's plans for a day, one card per person.
// Colors help tell people apart, but names are always written out too.

import { store } from '../store.js';
import { t, fmtDate, fmtTime, relativeDay, firstDayOfWeek } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, avatar, pageHeader, names } from '../ui/html.js';
import { openAddPersonSheet, openInviteSheet } from '../ui/people.js';
import { attempt, refresh, today } from '../app.js';
import { addDays, startOfWeek, compareItems, isValidISODate, expandItems } from '../core/dates.js';

let selected = null;

export function enter(_params, query) {
  selected = isValidISODate(query.day) ? query.day : today();
}

function memberItem(item, member) {
  const when = item.time ? fmtTime(item.time)
    : item.timeLabel ? t(`timeLabel.${item.timeLabel}`)
    : ['task', 'reminder'].includes(item.kind) ? t(`kind.${item.kind}`) : t('time.anytime');
  const responsible = store.member(item.responsibleId);
  let by = '';
  if (item.kind === 'pickup' && item.responsibleId === member.id && item.forIds.length && !item.forIds.includes(member.id)) {
    by = t('family.pickingUp', { names: names(item.forIds) });
  } else if (responsible && responsible.id !== member.id) {
    by = t('family.with', { name: responsible.name });
  } else if (item.responsibleId === member.id && item.forIds.length && !item.forIds.includes(member.id)) {
    by = t('reminders.forWho', { names: names(item.forIds) });
  }
  return `<li><button class="member-item" type="button" data-action="open-item" data-id="${esc(item.id)}" data-date="${esc(item.occurrenceDate || '')}">
    <span class="t">${esc(when)}</span>
    <span class="what">${item.done ? icon('check', { size: 16, cls: 'inline' }) : ''}${esc(item.title)}${by ? `<span class="by">${esc(by)}</span>` : ''}</span>
  </button></li>`;
}

function memberCard(member, dayItems) {
  const mine = dayItems.filter((i) => i.forIds.includes(member.id) || i.responsibleId === member.id);
  const isMe = member.id === store.me?.id;
  return `<article class="member-card" data-color="${esc(member.color)}">
    <a class="member-head" href="#/family/${esc(member.id)}">
      ${avatar(member, 'lg')}
      <span><span class="member-name">${esc(member.name)}${isMe ? ` <span class="muted">(${esc(t('you'))})</span>` : ''}</span>
      <span class="member-role">${esc(t(`role.${member.role}`))}</span></span>
      <span class="go">${icon('chevron-right', { cls: 'flip-rtl' })}<span class="visually-hidden">${esc(t('family.seeAll', { name: member.name }))}</span></span>
    </a>
    ${mine.length
      ? `<ul class="member-items">${mine.map((i) => memberItem(i, member)).join('')}</ul>`
      : `<p class="member-empty">${esc(t('family.nothing'))}</p>`}
  </article>`;
}

export function render() {
  const td = today();
  const start = startOfWeek(selected, firstDayOfWeek());
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const week = expandItems(store.items, days[0], days[6]);
  const busy = new Set(week.filter((i) => i.date && !i.done).map((i) => i.date));
  const dayItems = expandItems(store.items, selected, selected).filter((i) => i.date === selected).sort(compareItems);

  const strip = `
    <div class="weekstrip">
      <button class="icon-button week-nav" type="button" data-action="week" data-dir="-1" aria-label="${esc(t('family.prevWeek'))}">${icon('chevron-left', { cls: 'flip-rtl' })}</button>
      <div class="weekdays">
        ${days.map((d) => `<button class="day-btn${d === td ? ' is-today' : ''}${busy.has(d) ? ' has-items' : ''}" type="button" data-action="day" data-day="${d}" aria-pressed="${d === selected}" aria-label="${esc(fmtDate(d, 'long'))}">
          <span>${esc(fmtDate(d, 'weekdayShort'))}</span><span class="num">${Number(d.slice(8))}</span><span class="dot"></span>
        </button>`).join('')}
      </div>
      <button class="icon-button week-nav" type="button" data-action="week" data-dir="1" aria-label="${esc(t('family.nextWeek'))}">${icon('chevron-right', { cls: 'flip-rtl' })}</button>
    </div>`;

  return `<div class="page page-wide">
    ${pageHeader({ title: t('family.title'), sub: t('family.sub') })}
    ${strip}
    <h2 class="day-heading">${esc(t('family.dayHeading', { day: relativeDay(selected, td, { long: true }) }))}</h2>
    <div class="member-grid">${store.members.map((m) => memberCard(m, dayItems)).join('')}</div>
    ${store.isManager() ? `<div class="add-person-row">
      <button class="btn btn-soft btn-lg" type="button" data-action="add-person">${icon('user-plus')}<span>${esc(t('family.addPerson'))}</span></button>
      <button class="btn btn-secondary btn-lg" type="button" data-action="invite">${icon('send')}<span>${esc(t('family.invite'))}</span></button>
    </div>` : ''}
  </div>`;
}

export const actions = {
  day: (el) => {
    selected = el.dataset.day;
    refresh();
  },
  week: (el) => {
    selected = addDays(selected, 7 * Number(el.dataset.dir));
    refresh();
  },
  'add-person': () =>
    openAddPersonSheet({
      onSubmit: async ({ name, role }) => {
        const ok = await attempt(() => store.apply(store.repo.addMember({ name, role })));
        refresh();
        return Boolean(ok);
      },
    }),
  invite: () => openInviteSheet({ onDone: refresh }),
};
