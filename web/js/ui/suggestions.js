// "Found in your calendars": things Daymate found in connected calendars and
// inboxes, waiting for a yes or no. Nothing is added without a tap.

import { store } from '../store.js';
import { t, relativeDay } from '../i18n.js';
import { icon } from './icons.js';
import { esc, kindBadge, peopleChips, timeText } from './html.js';
import { sheet, toast } from './overlay.js';
import { attempt, refresh, today } from '../app.js';
import { detailRows, itemFormHTML, readItemForm, formProblem, showFormError, repeatText } from './items.js';

const PROVIDER_ICON = { google: 'calendar', apple: 'calendar', outlook: 'calendar', school: 'school', other: 'link' };

function sourceOf(sg) {
  const conn = store.connections.find((c) => c.id === sg.connectionId);
  if (sg.proposal.source === 'email') return { icon: 'mail', label: conn?.label || 'Email' };
  if (!conn) return { icon: 'calendar', label: '' };
  return { icon: conn.kind === 'file' ? 'file' : PROVIDER_ICON[conn.provider] || 'calendar', label: conn.label };
}

function when(p) {
  const repeat = (p.repeat || 'none') !== 'none' ? repeatText(p) : '';
  return [p.date ? relativeDay(p.date, today()) : '', timeText(p), repeat].filter(Boolean).join(' · ');
}

export function suggestionRow(sg, { compact = false } = {}) {
  const p = sg.proposal;
  const src = sourceOf(sg);
  return `<li class="sg-row">
    <button class="sg-main" type="button" data-action="sg-open" data-id="${esc(sg.id)}">
      ${kindBadge(p.kind)}
      <span class="tl-body">
        <span class="tl-title">${esc(p.title)}</span>
        <span class="tl-meta"><span>${esc(when(p))}</span>${!compact && p.location ? `<span class="where">${icon('map-pin')}${esc(p.location)}</span>` : ''}${peopleChips(p.forIds)}</span>
        ${src.label ? `<span class="sg-source">${icon(src.icon, { size: 14 })}${esc(src.label)}</span>` : ''}
      </span>
    </button>
    <div class="sg-actions">
      <button class="sg-btn sg-add" type="button" data-action="sg-add" data-id="${esc(sg.id)}" aria-label="${esc(t('sg.addOne', { title: p.title }))}">${icon('plus', { size: 22 })}</button>
      <button class="sg-btn sg-skip" type="button" data-action="sg-skip" data-id="${esc(sg.id)}" aria-label="${esc(t('sg.skipOne', { title: p.title }))}">${icon('x', { size: 20 })}</button>
    </div>
  </li>`;
}

/** The card on Today. */
export function suggestionsCard() {
  const list = store.suggestions;
  if (!list.length) return '';
  return `<section class="found" aria-labelledby="found-title">
    <div class="found-head">
      <h2 id="found-title"><span class="found-spark">${icon('sparkle', { size: 18 })}</span><span>${esc(t(list.length === 1 ? 'sg.titleOne' : 'sg.titleMany', { n: list.length }))}</span></h2>
      <button class="btn btn-sm btn-ghost" type="button" data-action="sg-review">${esc(t('sg.review'))}</button>
    </div>
    <p class="found-sub">${esc(t('sg.sub'))}</p>
    <ul class="sg-list">${list.slice(0, 3).map((sg) => suggestionRow(sg, { compact: true })).join('')}</ul>
    ${list.length > 3 ? `<button class="btn btn-secondary btn-block" type="button" data-action="sg-review">${esc(t('sg.seeAll', { n: list.length }))}</button>` : ''}
  </section>`;
}

export async function addSuggestion(id, overrides) {
  const sg = store.suggestions.find((s) => s.id === id);
  const res = await attempt(() => store.apply(store.repo.acceptSuggestion(id, overrides)));
  if (!res) return null;
  refresh();
  toast(t('sg.addedToast', { title: sg?.proposal.title || '' }));
  return res;
}

export async function skipSuggestion(id) {
  const res = await attempt(() => store.apply(store.repo.dismissSuggestion(id)));
  if (res) refresh();
  return res;
}

function listView() {
  const list = store.suggestions;
  if (!list.length) {
    return `<h2 id="sheet-title" class="sheet-title">${esc(t('sg.sheetTitle'))}</h2>
      <p class="empty">${icon('check-circle')}<span>${esc(t('sg.none'))}</span></p>`;
  }
  return `<h2 id="sheet-title" class="sheet-title">${esc(t('sg.sheetTitle'))}</h2>
    <p class="sheet-sub">${esc(t('sg.sheetSub'))}</p>
    <ul class="sg-list">${list.map((sg) => suggestionRow(sg)).join('')}</ul>
    <div class="sheet-actions">
      <button class="btn btn-primary btn-lg btn-block" type="button" data-action="sg-all">${icon('check')}<span>${esc(t('sg.addAll', { n: list.length }))}</span></button>
    </div>`;
}

function detailView(sg) {
  const p = sg.proposal;
  const src = sourceOf(sg);
  return `<button class="back-link" type="button" data-action="sg-back">${icon('arrow-left')}<span>${esc(t('back'))}</span></button>
    <div class="confirm-kind">${kindBadge(p.kind, 'lg')}<span class="kind-label">${esc(t(`kind.${p.kind}`))}</span></div>
    <h2 id="sheet-title" class="sheet-title" style="margin-top:.8rem">${esc(p.title)}</h2>
    ${detailRows(p)}
    ${src.label ? `<p class="heard">${icon(src.icon)}<span>${esc(t('sg.from', { source: src.label }))}${p.evidence && p.source === 'email' ? ` · “${esc(p.evidence)}”` : ''}</span></p>` : ''}
    <div class="sheet-actions">
      <button class="btn btn-primary btn-lg btn-block" type="button" data-action="sg-add" data-id="${esc(sg.id)}">${icon('check')}<span>${esc(t('confirm.yes'))}</span></button>
      <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="sg-edit" data-id="${esc(sg.id)}">${icon('edit')}<span>${esc(t('sg.changeFirst'))}</span></button>
      <button class="btn btn-ghost btn-block" type="button" data-action="sg-skip" data-id="${esc(sg.id)}">${esc(t('sg.notThis'))}</button>
    </div>`;
}

/** The review sheet: the whole list, one suggestion's details, or the form to change it first. */
export function openSuggestionsSheet(startId = null) {
  let current = startId;
  const show = () => {
    const sg = current && store.suggestions.find((s) => s.id === current);
    if (current && !sg) current = null;
    sheet.update(sg ? detailView(sg) : listView());
  };
  const after = () => {
    current = null;
    if (!store.suggestions.length) sheet.close();
    else show();
  };
  const actions = {
    'sg-open': (el) => { current = el.dataset.id; show(); },
    'sg-back': () => { current = null; show(); },
    'sg-add': async (el) => { if (await addSuggestion(el.dataset.id)) after(); },
    'sg-skip': async (el) => { if (await skipSuggestion(el.dataset.id)) after(); },
    'sg-edit': (el) => {
      const sg = store.suggestions.find((s) => s.id === el.dataset.id);
      if (!sg) return;
      sheet.update(`<h2 id="sheet-title" class="sheet-title">${esc(t('sg.changeFirst'))}</h2>${itemFormHTML(sg.proposal, { submitLabel: t('confirm.yes') })}`);
    },
    'cancel-edit': show,
    'save-form': async (form) => {
      const fields = readItemForm(form);
      const problem = formProblem(fields);
      if (problem) return showFormError(form, problem);
      if (await addSuggestion(current, fields)) after();
    },
    'sg-all': async () => {
      const res = await attempt(() => store.apply(store.repo.acceptAllSuggestions(store.suggestions.map((s) => s.id))));
      if (!res) return;
      refresh();
      toast(t('sg.allToast', { n: res.added }));
      after();
    },
  };
  sheet.open({ html: '', actions });
  show();
}
