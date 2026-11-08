// Screen 2, step 1: "Who is part of your family?"
// People are kept in a draft until Continue, so nothing is saved by accident.

import { store } from '../store.js';
import { t } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, avatar } from '../ui/html.js';
import { openAddPersonSheet } from '../ui/people.js';
import { attempt, go, refresh } from '../app.js';
import { COLORS, nextColor, initials } from '../core/family.js';

let draft = fresh();
function fresh() {
  return { householdName: '', myName: '', myRole: 'parent', people: [], error: '', saving: false };
}

export function enter() {
  if (!draft.people.length && !draft.myName) draft = fresh();
}

function peopleList() {
  const name = draft.myName.trim();
  const me = `<li class="people-row" id="me-row"${name ? '' : ' hidden'}>${avatar({ name: name || '?', color: COLORS[0] }, 'md')}
      <div class="who"><strong><span class="me-name">${esc(name)}</span> <span class="muted">(${esc(t('you'))})</span></strong><span class="muted">${esc(t(`role.${draft.myRole}`))}</span></div></li>`;
  const rows = draft.people.map((p, i) => `
    <li class="people-row">${avatar(p, 'md')}
      <div class="who"><strong>${esc(p.name)}</strong><span class="muted">${esc(t(`role.${p.role}`))}</span></div>
      <button class="icon-button" type="button" data-action="remove-person" data-index="${i}" aria-label="${esc(t('setup.remove', { name: p.name }))}">${icon('x')}</button>
    </li>`).join('');
  const hint = draft.people.length ? '' : `<p class="help" style="margin:0 0 .9rem">${esc(t('setup.noPeople'))}</p>`;
  return `<ul class="people-list">${me}${rows}</ul>${hint}`;
}

/** Keep the "you" row in sync while typing, without redrawing the page. */
function updateMeRow() {
  const row = document.getElementById('me-row');
  if (!row) return;
  const name = draft.myName.trim();
  row.hidden = !name;
  row.querySelector('.avatar').textContent = initials(name || '?');
  row.querySelector('.me-name').textContent = name;
}

export function render() {
  return `
    <div class="page setup">
      <div class="setup-head">
        <a class="back-link" href="#/welcome">${icon('arrow-left')}<span>${esc(t('back'))}</span></a>
        <span class="muted">${esc(t('setup.step', { n: 1 }))}</span>
      </div>
      <div class="steps" aria-hidden="true"><span class="on"></span><span></span></div>
      <h1 class="display">${esc(t('setup.title'))}</h1>
      <p class="lead">${esc(t('setup.sub'))}</p>

      <form data-submit="continue" novalidate>
        <div class="field">
          <label class="label" for="household">${esc(t('setup.familyName'))}</label>
          <input class="input" id="household" name="householdName" maxlength="60" autocomplete="off"
            placeholder="${esc(t('setup.familyNamePlaceholder'))}" value="${esc(draft.householdName)}" data-input="draft">
        </div>
        <div class="field">
          <label class="label" for="myname">${esc(t('setup.yourName'))}</label>
          <input class="input" id="myname" name="myName" maxlength="40" autocomplete="given-name"
            placeholder="${esc(t('setup.yourNamePlaceholder'))}" value="${esc(draft.myName)}" data-input="draft">
        </div>
        <fieldset class="field">
          <legend class="label">${esc(t('setup.youAre'))}</legend>
          <div class="chips">
            ${['parent', 'grandparent', 'caregiver'].map((r) => `<label class="chip"><input type="radio" name="myRole" value="${r}"${draft.myRole === r ? ' checked' : ''} data-change="draft-role"><span>${esc(t(`role.${r}`))}</span></label>`).join('')}
          </div>
        </fieldset>

        <section class="section" aria-labelledby="people-title">
          <div class="section-head"><h2 class="section-title" id="people-title">${esc(t('setup.people'))}</h2></div>
          ${peopleList()}
          <button class="btn btn-soft btn-block btn-lg" type="button" data-action="add-person">${icon('user-plus')}<span>${esc(t('setup.addPerson'))}</span></button>
        </section>

        <div class="invite-card">
          <span class="icon-wrap">${icon('send')}</span>
          <div><strong>${esc(t('setup.inviteTitle'))}</strong><p>${esc(t('setup.inviteText'))}</p></div>
        </div>

        <p class="form-error" role="alert">${esc(draft.error)}</p>
        <div class="sticky-actions">
          <button class="btn btn-primary btn-lg btn-block" type="submit"${draft.saving ? ' disabled' : ''}>
            <span>${esc(draft.saving ? t('loading') : t('continue'))}</span>${icon('arrow-right', { cls: 'flip-rtl' })}
          </button>
        </div>
      </form>
    </div>`;
}

export const actions = {
  draft: (el) => {
    draft[el.name] = el.value;
    if (el.name === 'myName') updateMeRow();
  },
  'draft-role': (el) => {
    draft.myRole = el.value;
    refresh();
  },
  'add-person': () =>
    openAddPersonSheet({
      onSubmit: ({ name, role }) => {
        draft.people.push({ name, role, color: nextColor([{ color: COLORS[0] }, ...draft.people]) });
        refresh();
      },
    }),
  'remove-person': (el) => {
    draft.people.splice(Number(el.dataset.index), 1);
    refresh();
  },
  continue: async () => {
    if (!draft.householdName.trim() || !draft.myName.trim()) {
      draft.error = t('setup.needNames');
      refresh();
      document.querySelector('.form-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    draft.error = '';
    draft.saving = true;
    refresh();
    const ok = await attempt(() => store.apply(store.repo.createHousehold({
      householdName: draft.householdName,
      me: { name: draft.myName, role: draft.myRole },
      members: draft.people.map(({ name, role }) => ({ name, role })),
    })));
    draft.saving = false;
    if (ok) {
      draft = fresh();
      go('/setup/invite');
    } else {
      refresh();
    }
  },
};
