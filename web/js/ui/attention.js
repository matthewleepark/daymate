// Rows for "Needs attention" (Today's card and the Week ahead screen).

import { store } from '../store.js';
import { t, fmtTime, relativeDay } from '../i18n.js';
import { icon } from './icons.js';
import { esc, timeText } from './html.js';

/** "Thu · 3:15 PM", "Today · After school". */
export function shortWhen(item, today) {
  return [item.date ? relativeDay(item.date, today) : '', timeText(item)].filter(Boolean).join(' · ');
}

export function attentionRow(a, today) {
  const first = a.items[0];
  const who = store.member(a.memberId);
  let main;
  let sub;
  let ic;
  let action = '';
  if (a.type === 'clash') {
    ic = 'alert-triangle';
    main = t('attention.clash', { name: who?.name || '', time: fmtTime(a.items[1].time) });
    sub = `${a.items.map((i) => i.title).join(` ${t('and')} `)} · ${relativeDay(a.date, today)}`;
  } else if (a.type === 'waiting') {
    ic = 'handoff';
    main = t('attention.waiting', { name: who?.name || '' });
    sub = `${first.title} · ${shortWhen(first, today)}`;
  } else {
    ic = 'hand';
    main = first.title;
    sub = `${shortWhen(first, today)} · ${t('attention.nobody')}`;
    if (store.canClaim(first)) {
      action = `<button class="btn btn-sm btn-primary" type="button" data-action="claim-row" data-id="${esc(first.id)}" data-date="${esc(first.occurrenceDate || '')}">${esc(t('claim.short'))}</button>`;
    }
  }
  return `<li class="att-row att-${a.type}">
    <button class="att-main" type="button" data-action="open-item" data-id="${esc(first.id)}" data-date="${esc(first.occurrenceDate || '')}">
      <span class="att-icon">${icon(ic)}</span>
      <span class="att-text"><strong>${esc(main)}</strong><small>${esc(sub)}</small></span>
    </button>${action}
  </li>`;
}
