// The week ahead: #/week
//
// Made for Sunday evening (the preview notification opens it), but useful any
// day: how busy each day is, what needs someone, and the plan day by day.

import { store } from '../store.js';
import { t, tn, fmtDate, relativeDay, capitalize } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, pageHeader } from '../ui/html.js';
import { timelineRow, todoRow } from '../ui/items.js';
import { attentionRow } from '../ui/attention.js';
import { today } from '../app.js';
import { addDays, compareItems, expandItems, nowHHMM } from '../core/dates.js';
import { findAttention, weekSummary } from '../core/attention.js';
import { SCHEDULED_KINDS, TODO_KINDS } from '../core/family.js';

const DAYS = 7;

export function render() {
  const td = today();
  const summary = weekSummary({ items: store.items, today: td, days: DAYS });
  const attention = store.me.access === 'own' ? [] : findAttention({ items: store.items, today: td, nowTime: nowHHMM(), days: DAYS });
  const all = expandItems(store.items, td, addDays(td, DAYS - 1));
  const max = Math.max(1, ...summary.byDay.map((d) => d.count));

  const bars = summary.byDay.map((d) => {
    const h = Math.round((d.count / max) * 100);
    const busiest = summary.busiest && d.date === summary.busiest.date;
    return `<a class="bar${busiest ? ' is-busiest' : ''}${d.date === td ? ' is-today' : ''}" href="#day-${d.date}" aria-label="${esc(`${fmtDate(d.date, 'long')}: ${tn('week.count', d.count)}`)}">
      <span class="bar-count">${d.count || ''}</span>
      <span class="bar-track"><span class="bar-fill" style="--h:${h}%"></span></span>
      <span class="bar-day">${esc(fmtDate(d.date, 'weekdayShort'))}</span>
    </a>`;
  }).join('');

  const facts = [
    tn('week.count', summary.total),
    summary.unowned ? tn('week.unowned', summary.unowned) : t('week.allOwned'),
    summary.clashes ? tn('week.clashes', summary.clashes) : '',
  ].filter(Boolean);

  const days = summary.byDay.map((d) => {
    const scheduled = all.filter((i) => i.date === d.date && SCHEDULED_KINDS.includes(i.kind)).sort(compareItems);
    const todos = all.filter((i) => i.date === d.date && TODO_KINDS.includes(i.kind)).sort(compareItems);
    const body = scheduled.length || todos.length
      ? `${scheduled.length ? `<ol class="timeline">${scheduled.map((i) => timelineRow(i)).join('')}</ol>` : ''}
         ${todos.length ? `<ul class="todo-list" style="margin-top:.65rem">${todos.map((i) => todoRow(i, { showDay: false })).join('')}</ul>` : ''}`
      : `<p class="free-day">${icon('sun', { size: 20 })}<span>${esc(t('week.free'))}</span></p>`;
    return `<section class="week-day" id="day-${d.date}" aria-labelledby="wd-${d.date}">
      <h2 class="week-day-title" id="wd-${d.date}">${esc(capitalize(relativeDay(d.date, td, { long: true })))}
        ${d.date === td || d.date === addDays(td, 1) ? `<span class="muted">${esc(fmtDate(d.date, 'short'))}</span>` : ''}</h2>
      ${body}
    </section>`;
  }).join('');

  return `<div class="page page-mid">
    <a class="back-link" href="#/family">${icon('arrow-left')}<span>${esc(t('nav.family'))}</span></a>
    ${pageHeader({ eyebrow: t('week.eyebrow'), title: t('week.title'), sub: facts.join(' · ') })}
    <div class="week-bars" role="list">${bars}</div>
    ${attention.length ? `<section class="attention" aria-labelledby="att-title" style="margin-top:1.4rem">
      <div class="attention-head"><h2 id="att-title">${icon('flag', { size: 20 })}<span>${esc(t('attention.title'))}</span><span class="count">${attention.length}</span></h2></div>
      <ul class="att-list">${attention.map((a) => attentionRow(a, td)).join('')}</ul>
    </section>` : `<p class="all-clear">${icon('check-circle')}<span>${esc(t('week.allClear'))}</span></p>`}
    <div class="week-days">${days}</div>
  </div>`;
}
