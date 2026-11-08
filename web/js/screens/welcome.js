// Screen 1: Welcome.

import { store } from '../store.js';
import { t, LANGUAGES, lang, setLanguage } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, logoMark } from '../ui/html.js';
import { sheet } from '../ui/overlay.js';
import { attempt, go, refresh, today, errorText } from '../app.js';

// An original illustration: a family of rounded, friendly figures under a
// warm sun, next to a shared checklist.
function illustration() {
  const ink = '#2E3430';
  const face = (cx, cy, s = 1, glasses = false) => {
    const eye = glasses ? 10 : 5; // distance of each eye from the middle
    const w = glasses ? 7 : 8;
    return `
    <g stroke="${ink}" stroke-width="${2.6 * s}" stroke-linecap="round" fill="none">
      <path d="M${cx - (eye + w / 2) * s} ${cy} q${(w / 2) * s} ${4.5 * s} ${w * s} 0"/>
      <path d="M${cx + (eye - w / 2) * s} ${cy} q${(w / 2) * s} ${4.5 * s} ${w * s} 0"/>
      <path d="M${cx - 4.5 * s} ${cy + 12 * s} q${4.5 * s} ${5 * s} ${9 * s} 0"/>
      ${glasses ? `<circle cx="${cx - eye * s}" cy="${cy + 1.5 * s}" r="${7 * s}" stroke-width="${2 * s}"/><circle cx="${cx + eye * s}" cy="${cy + 1.5 * s}" r="${7 * s}" stroke-width="${2 * s}"/><path d="M${cx - 3 * s} ${cy} q${3 * s} ${-2.5 * s} ${6 * s} 0" stroke-width="${2 * s}"/>` : ''}
    </g>
    <circle cx="${cx - (glasses ? 19 : 13) * s}" cy="${cy + 10 * s}" r="${4 * s}" fill="#E6A898" opacity=".55"/>
    <circle cx="${cx + (glasses ? 19 : 13) * s}" cy="${cy + 10 * s}" r="${4 * s}" fill="#E6A898" opacity=".55"/>`;
  };
  const sparkle = (x, y, r) => `<path d="M${x} ${y - r}c${r * 0.18} ${r * 0.62} ${r * 0.38} ${r * 0.82} ${r} ${r}c-${r * 0.62} ${r * 0.18}-${r * 0.82} ${r * 0.38}-${r} ${r}c-${r * 0.18}-${r * 0.62}-${r * 0.38}-${r * 0.82}-${r}-${r}c${r * 0.62}-${r * 0.18} ${r * 0.82}-${r * 0.38} ${r}-${r}z" fill="#C9A77C"/>`;

  return `<svg viewBox="0 0 360 300" role="img" aria-label="${esc(t('welcome.art'))}">
    <defs><clipPath id="dm-card"><rect x="34" y="30" width="104" height="82" rx="16"/></clipPath></defs>
    <circle cx="190" cy="168" r="128" fill="#F1E3CD"/>
    <circle cx="272" cy="78" r="46" fill="#F6E2BC" opacity=".8"/>
    <circle cx="272" cy="78" r="30" fill="#EAC487"/>
    <ellipse cx="186" cy="266" rx="160" ry="20" fill="#D9E4D6"/>

    <rect x="38" y="36" width="104" height="82" rx="16" fill="${ink}" opacity=".06"/>
    <g clip-path="url(#dm-card)">
      <rect x="34" y="30" width="104" height="82" fill="#FFFDF8"/>
      <rect x="34" y="30" width="104" height="20" fill="#A8BFA8"/>
    </g>
    <circle cx="52" cy="66" r="7" fill="#4E6E55"/><path d="M48.5 66l2.5 2.5 4.5-4.5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M66 66h56" stroke="#E4DED2" stroke-width="6" stroke-linecap="round"/>
    <circle cx="52" cy="84" r="7" fill="#4E6E55"/><path d="M48.5 84l2.5 2.5 4.5-4.5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M66 84h40" stroke="#E4DED2" stroke-width="6" stroke-linecap="round"/>
    <circle cx="52" cy="102" r="6" fill="none" stroke="#C9C1B1" stroke-width="2.4"/>
    <path d="M66 102h48" stroke="#E4DED2" stroke-width="6" stroke-linecap="round"/>

    <circle cx="99" cy="134" r="13" fill="#E9E6DF"/>
    <rect x="70" y="140" width="58" height="126" rx="29" fill="#A8BFA8"/>
    ${face(99, 172, 1, true)}

    <rect x="134" y="102" width="62" height="164" rx="31" fill="#DDA48E"/>
    <path d="M134 133a31 31 0 0 1 62 0c-10-9-20-11-31-11s-21 2-31 11z" fill="#6B4A3A"/>
    ${face(165, 140)}

    <rect x="202" y="112" width="60" height="154" rx="30" fill="#AFC9DB"/>
    <path d="M202 142a30 30 0 0 1 60 0c-6-11-17-15-30-15-9 0-17 3-23 9z" fill="#3E3A36"/>
    ${face(232, 150)}

    <path d="M301 206c6-18 10-34 18-52" stroke="${ink}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <ellipse cx="322" cy="140" rx="15" ry="18" fill="#E6B8AA"/>
    <path d="M318 157l4 4 4-4z" fill="#E6B8AA"/>
    <rect x="268" y="182" width="48" height="84" rx="24" fill="#EBD99B"/>
    ${face(292, 210, 0.8)}

    ${sparkle(176, 62, 9)}${sparkle(30, 178, 7)}${sparkle(334, 236, 6)}
  </svg>`;
}

function languagePicker() {
  return `<label class="lang-select">${icon('globe', { size: 20 })}<span>${esc(LANGUAGES.find((l) => l.code === lang())?.name || 'English')}</span>
    <select data-change="language" aria-label="${esc(t('welcome.language'))}">
      ${LANGUAGES.map((l) => `<option value="${l.code}"${l.code === lang() ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}
    </select>
  </label>`;
}

export function render() {
  return `
    <div class="welcome">
      <div class="welcome-top">
        <span class="brand">${logoMark(42)}<span>${esc(t('appName'))}</span></span>
        ${languagePicker()}
      </div>
      <div class="welcome-art">
        ${illustration()}
        <p class="tagline">${esc(t('tagline'))}</p>
      </div>
      <div class="welcome-main">
        <h1 class="display">${esc(t('welcome.title'))}</h1>
        <p class="lead">${esc(t('welcome.sub'))}</p>
        <div class="welcome-actions">
          <a class="btn btn-primary btn-lg btn-block" href="#/setup"><span>${esc(t('welcome.start'))}</span>${icon('arrow-right', { cls: 'flip-rtl' })}</a>
          <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="have-account">${esc(t('welcome.haveAccount'))}</button>
        </div>
        <button class="link-button" type="button" data-action="sample">${esc(t('welcome.sample'))}</button>
      </div>
    </div>`;
}

async function loadSample() {
  const ok = await attempt(() => store.apply(store.repo.createSample(today())));
  if (ok) {
    sheet.close();
    go('/today');
  }
}

function signInSheet() {
  sheet.open({
    html: `
      <h2 id="sheet-title" class="sheet-title">${esc(t('signin.title'))}</h2>
      <p class="sheet-sub">${esc(t('signin.sub'))}</p>
      <form data-submit="join-code" novalidate>
        <div class="field">
          <label class="label" for="s-code">${esc(t('signin.label'))}</label>
          <input class="input input-code" id="s-code" name="code" maxlength="9" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="K7QP-2M4X" autofocus>
        </div>
        <p class="form-error" role="alert"></p>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${esc(t('signin.submit'))}</button>
      </form>
      <p class="help" style="margin-top:1rem">${esc(t('signin.help'))}</p>`,
    actions: {
      'join-code': async (form) => {
        const error = form.querySelector('.form-error');
        if (store.mode === 'local') {
          error.textContent = t('signin.local');
          if (!form.querySelector('[data-action="sample"]')) {
            form.insertAdjacentHTML('beforeend', `<button class="btn btn-soft btn-block" type="button" data-action="sample" style="margin-top:.7rem">${esc(t('welcome.sample'))}</button>`);
          }
          return;
        }
        const code = String(new FormData(form).get('code') || '');
        try {
          await store.apply(store.repo.join(code));
          sheet.close();
          go('/today');
        } catch (err) {
          error.textContent = err.code === 'too_many_tries' ? t('signin.tooMany') : errorText(err);
        }
      },
      sample: loadSample,
    },
  });
}

export const actions = {
  'have-account': signInSheet,
  sample: loadSample,
  language: (el) => {
    setLanguage(el.value);
    store.setPrefs({ lang: el.value });
    refresh();
  },
};
