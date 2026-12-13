// Small building blocks that return HTML strings.
// Every piece of user text goes through esc() so names like "<script>" are
// shown as text instead of running as code.

import { t, fmtTime, relativeDay } from '../i18n.js';
import { icon, KIND_ICONS } from './icons.js';
import { initials } from '../core/family.js';
import { todayISO } from '../core/dates.js';
import { store } from '../store.js';

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function avatar(member, size = 'md') {
  if (!member) return '';
  return `<span class="avatar avatar-${size}" data-color="${esc(member.color)}" aria-hidden="true">${esc(initials(member.name))}</span>`;
}

export function personChip(member) {
  if (!member) return '';
  return `<span class="person-chip">${avatar(member, 'xs')}<span>${esc(member.name)}</span></span>`;
}

export function peopleChips(ids) {
  const chips = (ids || []).map((id) => personChip(store.member(id))).filter(Boolean);
  return chips.length ? `<span class="people">${chips.join('')}</span>` : '';
}

export function names(ids) {
  return (ids || []).map((id) => store.member(id)?.name).filter(Boolean).join(', ');
}

export function kindBadge(kind, size = '') {
  return `<span class="kind-badge ${size}" data-kind="${esc(kind)}">${icon(KIND_ICONS[kind] || 'star')}</span>`;
}

/** "4:30 PM", "4:30 – 5:45 PM", "After school", or '' when there is no time. */
export function timeText(item) {
  if (item.time && item.endTime) return `${fmtTime(item.time)} – ${fmtTime(item.endTime)}`;
  if (item.time) return fmtTime(item.time);
  if (item.timeLabel) return t(`timeLabel.${item.timeLabel}`);
  return '';
}

export function logoMark(size = 40) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="14" fill="#A8BFA8"/><path d="M12 32a12 12 0 0 1 24 0z" fill="#FFF8EC"/><path d="M24 15.5v-4M13.4 21.4l-2.8-2.8M34.6 21.4l2.8-2.8" stroke="#FFF8EC" stroke-width="2.6" stroke-linecap="round"/><path d="M9 32h30" stroke="#2E3430" stroke-width="2.6" stroke-linecap="round"/></svg>`;
}

/** Page title block. The avatar button opens settings (phones only; desktop uses the sidebar). */
export function pageHeader({ eyebrow = '', title, sub = '', back = '' }) {
  const me = store.me;
  return `
    ${back ? `<a class="back-link" href="${esc(back.href)}">${icon('arrow-left')}<span>${esc(back.label)}</span></a>` : ''}
    <header class="page-head">
      <div>
        ${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}
        <h1 class="display">${esc(title)}</h1>
        ${sub ? `<p class="sub">${esc(sub)}</p>` : ''}
      </div>
      ${me ? `<button class="you-button" type="button" data-action="open-you" aria-label="${esc(t('nav.settings'))}">${avatar(me, 'lg')}</button>` : ''}
    </header>`;
}

/** "Thu · 3:15 PM", "Today · After school": the short "when" used in lists and cards. */
export function shortWhen(item, today = todayISO()) {
  return [item.date ? relativeDay(item.date, today) : '', timeText(item)].filter(Boolean).join(' · ');
}

/**
 * The "are you sure?" sheet, used for every delete, remove and disconnect.
 * yesAction / noAction are data-action names handled by the sheet's actions.
 */
export function confirmHTML({ title, text = '', yes, yesAction, yesIcon = '', no = t('cancel'), noAction = 'close-sheet' }) {
  return `
    <h2 id="sheet-title" class="sheet-title">${esc(title)}</h2>
    ${text ? `<p class="sheet-sub">${esc(text)}</p>` : ''}
    <div class="sheet-actions">
      <button class="btn btn-danger btn-lg btn-block" type="button" data-action="${esc(yesAction)}">${yesIcon ? icon(yesIcon) : ''}<span>${esc(yes)}</span></button>
      <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="${esc(noAction)}">${esc(no)}</button>
    </div>`;
}
