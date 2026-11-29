// Screen 4: Add Something. Speak it, take a picture, or type it.
//
// Flow:  choose -> input -> thinking -> (results) -> question* -> confirm
//        -> (change something) -> done
// Golden rule: nothing is saved until the person taps "Yes, add it".
// Missing details become one simple question at a time.

import { store } from '../store.js';
import { t, tn, fmtDate, locale, relativeDay, lang } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { esc, avatar, kindBadge, peopleChips, pageHeader, timeText } from '../ui/html.js';
import { detailRows, itemFormHTML, readItemForm, formProblem, showFormError, fullWhen } from '../ui/items.js';
import { toast } from '../ui/overlay.js';
import { attempt, refresh, go, today, errorText, pasteToAdd } from '../app.js';
import { canPaste } from '../ui/quick.js';
import { openQuestions } from '../core/understand.js';
import { sampleFlyerImage, sampleFlyerProposals } from '../core/sample.js';
import { addDays, daysBetween } from '../core/dates.js';
import { TIME_LABELS, TODO_KINDS } from '../core/family.js';

const ITEM_FIELDS = ['kind', 'title', 'date', 'time', 'endTime', 'timeLabel', 'location', 'forIds', 'responsibleId', 'remind', 'notes', 'repeat', 'repeatUntil'];

let st = fresh();
let active = false;
let recognition = null;

function fresh(mode = null) {
  return {
    step: mode ? 'input' : 'choose',
    mode,
    text: '',
    transcript: '',
    listening: false,
    speechError: '',
    error: '',
    photoUrl: null,
    noAI: false,
    proposals: [],
    index: 0,
    current: null,
    added: [],
    forDraft: [],
    lastAdded: null,
  };
}

function speechSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/** Examples that use this family's own names, so they feel real. */
function examples() {
  const kid = store.members.find((m) => m.role === 'child');
  const grand = store.members.find((m) => m.role === 'grandparent');
  if (lang() === 'ko') {
    return [
      '축구 연습은 화요일 오후 4시 반',
      `${kid ? kid.name : '지민'}이 다음 주 금요일 오후 3시에 치과 예약`,
      grand ? `${grand.name}가 방과 후에 아이들 데리러 가요` : '목요일 퇴근 후에 약 찾아오기',
      '내일 준비물 챙기기',
    ];
  }
  if (lang() === 'es' && store.ai) {
    return [
      'El entrenamiento de fútbol es el martes a las 4:30',
      `${kid ? kid.name : 'Emma'} tiene cita con el dentista el próximo viernes`,
      grand ? `${grand.name} recoge a los niños después del colegio` : 'Recoger la medicina el jueves después del trabajo',
      'Recordar llevar la autorización mañana',
    ];
  }
  return [
    'Soccer practice is Tuesday at 4:30',
    `${kid ? kid.name : 'Emma'} has a dentist appointment next Friday`,
    grand ? `${grand.name} is picking the kids up after school` : 'Pick up medicine Thursday after work',
    'Remember to bring the permission slip tomorrow',
  ];
}

function context(source) {
  return {
    today: today(),
    members: store.members.map(({ id, name, role }) => ({ id, name, role })),
    meId: store.me?.id || null,
    locale: locale(),
    source,
  };
}

// ---------- lifecycle ----------

export function enter(params, query) {
  stopListening();
  active = true;
  st = fresh(params.mode || null);
  if (query.text && params.mode !== 'photo') {
    st.mode = 'type';
    understand(query.text, 'text');
  } else if (params.mode === 'speak' && query.auto && speechSupported()) {
    // From "quick add": start listening at once (still inside the tap that asked for it).
    startListening();
  } else if (params.mode === 'photo' && query.shared) {
    readSharedPhoto();
  }
}

/** A photo shared to Daymate from another app (Android): the service worker kept it for us. */
async function readSharedPhoto() {
  try {
    const cache = await caches.open('daymate-share');
    const hit = await cache.match('./shared-image');
    if (!hit) return;
    await cache.delete('./shared-image');
    const url = URL.createObjectURL(await hit.blob());
    if (active) readPhoto(url);
  } catch {
    // Nothing shared, or caches unavailable: the normal photo screen stays.
  }
}

export function leave() {
  active = false;
  stopListening();
}

export function mount(view) {
  if (st.step === 'input' && st.mode === 'type') view.querySelector('#type-text')?.focus();
}

// ---------- understanding ----------

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function understand(text, source) {
  const session = st;
  st.text = text;
  st.step = 'thinking';
  st.photoUrl = null;
  st.error = '';
  refresh();
  try {
    const [result] = await Promise.all([store.repo.understandText(text, context(source)), pause(500)]);
    if (!active || st !== session) return;
    showProposals(result);
  } catch (err) {
    if (!active || st !== session) return;
    st.step = 'input';
    st.mode = st.mode || 'type';
    st.error = errorText(err);
    refresh();
  }
}

function showProposals(result) {
  st.proposals = (result.proposals || []).map((p) => ({ ...p, skip: { ...(p.skip || {}) } }));
  st.added = [];
  if (!st.proposals.length) {
    st.step = 'input';
    st.error = t(st.mode === 'photo' ? 'photo.none' : 'nothingFound');
  } else if (st.proposals.length === 1) {
    review(0);
  } else {
    st.step = 'results';
  }
  refresh();
}

function review(index) {
  st.index = index;
  const p = JSON.parse(JSON.stringify(st.proposals[index]));
  p.skip = p.skip || {};
  p.questions = openQuestions(p);
  st.current = p;
  st.forDraft = [...p.forIds];
  st.step = p.questions.length ? 'question' : 'confirm';
}

function answer(field, value) {
  const p = st.current;
  const drop = (f) => { p.guessed = p.guessed.filter((g) => g !== f); };
  if (field === 'date') {
    if (value === 'skip') p.skip.date = true;
    else p.date = value;
    drop('date');
  } else if (field === 'time') {
    if (value === 'skip') p.skip.time = true;
    else if (TIME_LABELS.includes(value)) { p.timeLabel = value; p.time = null; }
    else { p.time = value; p.timeLabel = null; }
    drop('time');
  } else if (field === 'for') {
    p.forIds = value;
    if (!value.length) p.skip.for = true;
    drop('for');
  } else if (field === 'responsible') {
    if (value === 'skip') p.skip.responsible = true;
    else p.responsibleId = value;
    drop('responsible');
  }
  p.questions = openQuestions(p);
  st.forDraft = [...p.forIds];
  st.step = p.questions.length ? 'question' : 'confirm';
  refresh();
}

// ---------- microphone ----------

function startListening() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    st.error = t('speak.unsupported');
    refresh();
    return;
  }
  const session = st;
  const rec = new SR();
  recognition = rec;
  rec.lang = locale();
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = '';
  session.transcript = '';
  session.error = '';
  session.speechError = '';
  session.listening = true;

  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    session.transcript = `${finalText} ${interim}`.trim();
    const el = document.getElementById('transcript');
    if (el && st === session) {
      el.textContent = session.transcript;
      el.classList.remove('placeholder');
    }
  };
  rec.onerror = (e) => {
    session.speechError = e.error || 'failed';
  };
  rec.onend = () => {
    if (recognition === rec) recognition = null;
    if (!active || st !== session) return;
    session.listening = false;
    const text = session.transcript.trim();
    if (text) {
      understand(text, 'voice');
      return;
    }
    const code = session.speechError;
    if (code === 'not-allowed' || code === 'service-not-allowed') session.error = t('speak.denied');
    else if (code && code !== 'no-speech' && code !== 'aborted') session.error = t('speak.failed');
    else if (code !== 'aborted') session.error = t('speak.nothing');
    refresh();
  };

  try {
    rec.start();
  } catch {
    session.listening = false;
    session.error = t('speak.failed');
    recognition = null;
  }
  refresh();
}

function stopListening() {
  if (recognition) {
    try {
      recognition.stop();
    } catch {
      // already stopped
    }
  }
}

// ---------- photos ----------

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Shrink to at most 1568px and JPEG: faster uploads, and the size Claude reads best. */
async function toJpeg(src, max = 1568) {
  const img = await loadImage(src);
  const w0 = img.naturalWidth || 600;
  const h0 = img.naturalHeight || 800;
  const scale = Math.min(1, max / Math.max(w0, h0));
  const w = Math.round(w0 * scale);
  const h = Math.round(h0 * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function readPhoto(src, { isSample = false } = {}) {
  const session = st;
  st.photoUrl = src;
  st.step = 'thinking';
  st.error = '';
  st.noAI = false;
  refresh();
  try {
    let result;
    if (isSample && !store.ai) {
      await pause(1800);
      result = { proposals: sampleFlyerProposals(today(), store.members), engine: 'sample' };
    } else {
      const jpeg = await toJpeg(src);
      [result] = await Promise.all([store.repo.understandPhoto(jpeg, context('photo')), pause(900)]);
      if (result.engine === 'sample' && !isSample) {
        // No AI reader: be honest and show the sample flyer it "read" instead.
        st.noAI = true;
        st.photoUrl = sampleFlyerImage(today());
      }
    }
    if (!active || st !== session) return;
    showProposals(result);
  } catch (err) {
    if (!active || st !== session) return;
    st.step = 'input';
    st.error = err?.code === 'offline' ? errorText(err) : t('photo.failed');
    refresh();
  }
}

// ---------- views ----------

function flowHead(title) {
  return `<a class="back-link" href="#/add">${icon('arrow-left')}<span>${esc(t('add.allWays'))}</span></a>
    <h1 class="display" style="font-size:2rem;margin-block:.3rem 1rem">${esc(title)}</h1>`;
}

function assistantSays(text) {
  return `<div class="assistant"><span class="assistant-mark">${icon('sparkle')}</span><p>${esc(text)}</p></div>`;
}

function exampleButtons(source) {
  return `<div class="examples">${examples().map((e) =>
    `<button class="example" type="button" data-action="example" data-source="${source}" data-text="${esc(e)}">${icon('sparkle')}<span>${esc(e)}</span></button>`).join('')}</div>`;
}

function chooseView() {
  const option = (href, ic, tone, title, ex) => `
    <a class="add-option" href="${href}">
      <span class="tile-icon ${tone}">${icon(ic)}</span>
      <span><strong>${esc(title)}</strong><span class="ex">${esc(ex)}</span></span>
      <span class="go">${icon('chevron-right', { cls: 'flip-rtl' })}</span>
    </a>`;
  return `<div class="page page-mid">
    ${pageHeader({ title: t('add.title'), sub: t('add.sub') })}
    <div class="add-options as-grid">
      ${option('#/add/speak', 'mic', 'tone-sage', t('add.speakTitle'), t('add.speakEx'))}
      ${option('#/add/photo', 'camera', 'tone-sky', t('add.photoTitle'), t('add.photoEx'))}
      ${option('#/add/type', 'edit', 'tone-sand', t('add.typeTitle'), t('add.typeEx'))}
    </div>
    ${canPaste() ? `<button class="paste-row" type="button" data-action="paste">
      <span class="tile-icon tone-lilac">${icon('clipboard')}</span>
      <span><strong>${esc(t('paste.title'))}</strong><span class="ex">${esc(t('paste.ex'))}</span></span>
    </button>` : ''}
    <p class="tip">${icon('zap', { size: 18 })}<span>${esc(t('quick.tip'))}</span></p>
  </div>`;
}

function typeForm(label) {
  return `<form data-submit="type-submit" novalidate>
    <div class="label-row">
      <label class="label" for="type-text">${esc(label)}</label>
      ${canPaste() ? `<button class="btn btn-sm btn-ghost" type="button" data-action="paste-into">${icon('clipboard', { size: 18 })}<span>${esc(t('paste.button'))}</span></button>` : ''}
    </div>
    <textarea class="textarea" id="type-text" name="text" rows="3" maxlength="500" placeholder="${esc(t('type.placeholder'))}" style="margin-top:.4rem">${esc(st.text)}</textarea>
    <button class="btn btn-primary btn-lg btn-block" type="submit" style="margin-top:1rem"><span>${esc(t('type.submit'))}</span>${icon('arrow-right', { cls: 'flip-rtl' })}</button>
  </form>`;
}

function typeView() {
  return `<div class="page flow">
    ${flowHead(t('type.title'))}
    ${st.error ? `<p class="form-error" role="alert">${esc(st.error)}</p>` : ''}
    ${typeForm(t('type.label'))}
    <section class="section"><h2 class="label">${esc(t('type.examples'))}</h2>${exampleButtons('text')}</section>
  </div>`;
}

function speakView() {
  const supported = speechSupported();
  const listening = st.listening;
  return `<div class="page flow">
    ${flowHead(t('speak.title'))}
    ${supported ? `<div class="mic-stage">
      <button class="mic-button${listening ? ' listening' : ''}" type="button" data-action="mic" aria-pressed="${listening}" aria-label="${esc(t(listening ? 'speak.stop' : 'speak.start'))}">${icon(listening ? 'stop' : 'mic')}</button>
      <p class="transcript${st.transcript ? '' : ' placeholder'}" id="transcript" aria-live="polite">${esc(st.transcript || t(listening ? 'speak.listening' : 'speak.tap'))}</p>
      <button class="btn ${listening ? 'btn-secondary' : 'btn-primary'} btn-lg" type="button" data-action="mic">${icon(listening ? 'stop' : 'mic')}<span>${esc(t(listening ? 'speak.stop' : 'speak.start'))}</span></button>
    </div>` : ''}
    ${st.error || !supported ? `<p class="note" style="margin-block:1rem">${icon('info')}<span>${esc(st.error || t('speak.unsupported'))}</span></p>` : ''}
    ${!supported || st.speechError === 'not-allowed' ? typeForm(t('type.label')) : ''}
    <section class="section"><h2 class="label">${esc(t('speak.trySaying'))}</h2>${exampleButtons('voice')}</section>
  </div>`;
}

function photoView() {
  return `<div class="page flow">
    ${flowHead(t('photo.title'))}
    <p class="lead">${esc(t('photo.hint'))}</p>
    ${st.error ? `<p class="form-error" role="alert" style="margin-top:1rem">${esc(st.error)}</p>` : ''}
    <div class="photo-actions">
      <input class="visually-hidden" type="file" id="photo-camera" accept="image/*" capture="environment" data-change="photo">
      <label class="btn btn-primary btn-lg btn-block" for="photo-camera">${icon('camera')}<span>${esc(t('photo.take'))}</span></label>
      <input class="visually-hidden" type="file" id="photo-library" accept="image/*" data-change="photo">
      <label class="btn btn-secondary btn-lg btn-block" for="photo-library">${icon('image')}<span>${esc(t('photo.choose'))}</span></label>
      <button class="btn btn-soft btn-lg btn-block" type="button" data-action="photo-sample">${icon('sparkle')}<span>${esc(t('photo.sample'))}</span></button>
    </div>
  </div>`;
}

function thinkingView() {
  return `<div class="page flow"><div class="thinking">
    ${st.photoUrl ? `<div class="photo-frame scanning"><img src="${esc(st.photoUrl)}" alt=""></div>` : ''}
    <div class="dots" aria-hidden="true"><span></span><span></span><span></span></div>
    <p class="lead" role="status">${esc(t(st.photoUrl ? 'photo.reading' : 'thinking'))}</p>
    ${st.text && !st.photoUrl ? `<p class="transcript">“${esc(st.text)}”</p>` : ''}
  </div></div>`;
}

function shortWhen(p) {
  const parts = [];
  if (p.date) parts.push(relativeDay(p.date, today()));
  const time = timeText(p);
  if (time) parts.push(time);
  return parts.join(' · ');
}

function resultsView() {
  const rows = st.proposals.map((p, i) => {
    const added = st.added.includes(i);
    return `<li class="found-row${added ? ' is-added' : ''}">
      ${kindBadge(p.kind)}
      <span class="tl-body"><span class="tl-title">${esc(p.title)}</span><span class="tl-meta">${esc(shortWhen(p))}</span></span>
      ${added
        ? `<span class="tag tag-done">${icon('check')}${esc(t('photo.added'))}</span>`
        : `<button class="btn btn-sm btn-primary" type="button" data-action="review" data-index="${i}">${esc(t('photo.review'))}</button>`}
    </li>`;
  }).join('');
  return `<div class="page flow">
    ${flowHead(t('photo.title'))}
    ${st.noAI ? `<p class="note" style="margin-bottom:1rem">${icon('info')}<span>${esc(t('photo.sampleNote'))}</span></p>` : ''}
    ${assistantSays(tn('photo.found', st.proposals.length))}
    ${st.photoUrl ? `<img class="photo-thumb" src="${esc(st.photoUrl)}" alt="" style="margin-block-end:1rem">` : ''}
    <ul class="found-list">${rows}</ul>
    <div class="flow-actions"><a class="btn btn-secondary btn-lg btn-block" href="#/today">${esc(t('done'))}</a></div>
  </div>`;
}

function progress() {
  if (st.proposals.length < 2) return '';
  return `<span class="tag tag-soft">${esc(t('confirm.progress', { n: st.index + 1, total: st.proposals.length }))}</span>`;
}

function flowTop() {
  return `<div class="flow-head"><a class="back-link" href="#/add">${icon('arrow-left')}<span>${esc(t('add.allWays'))}</span></a>${progress()}</div>`;
}

function soFar(p) {
  const bits = [`<strong>${esc(p.title)}</strong>`];
  if (p.date) bits.push(esc(relativeDay(p.date, today())));
  const time = timeText(p);
  if (time) bits.push(esc(time));
  const people = peopleChips(p.forIds);
  return `<p class="so-far"><span>${esc(t('q.soFar'))}</span>${kindBadge(p.kind)}<span>${bits.join(' · ')}</span>${people}</p>`;
}

function questionView() {
  const p = st.current;
  const field = p.questions[0];
  const td = today();
  const me = store.me;
  const isTodo = TODO_KINDS.includes(p.kind);
  let prompt = '';
  let body = '';

  if (field === 'date') {
    prompt = t(isTodo ? 'q.dateTodo' : 'q.date', { title: p.title });
    const days = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(td, n));
    body = `
      <div class="chips">${days.map((d) => {
        const diff = daysBetween(td, d);
        const label = diff < 2 ? relativeDay(d, td) : fmtDate(d, 'medium');
        return `<button class="chip" type="button" data-action="answer" data-field="date" data-value="${d}">${esc(label)}</button>`;
      }).join('')}</div>
      <p class="or">${esc(t('q.or'))}</p>
      <form class="inline-form" data-submit="answer-date" novalidate>
        <input class="input" type="date" name="date" min="${td}" aria-label="${esc(t('q.pickDate'))}">
        <button class="btn btn-primary" type="submit">${esc(t('q.useDate'))}</button>
      </form>
      ${isTodo ? `<button class="btn btn-ghost btn-block" type="button" data-action="answer" data-field="date" data-value="skip" style="margin-top:.8rem">${esc(t('q.noDate'))}</button>` : ''}`;
  } else if (field === 'time') {
    prompt = t('q.time', { title: p.title });
    body = `
      <form class="inline-form" data-submit="answer-time" novalidate>
        <input class="input" type="time" name="time" aria-label="${esc(t('field.time'))}">
        <button class="btn btn-primary" type="submit">${esc(t('q.useTime'))}</button>
      </form>
      <p class="or" style="margin-top:1rem">${esc(t('q.partOfDay'))}</p>
      <div class="chips">${['morning', 'afternoon', 'afterSchool', 'evening'].map((l) =>
        `<button class="chip" type="button" data-action="answer" data-field="time" data-value="${l}">${esc(t(`timeLabel.${l}`))}</button>`).join('')}</div>
      <button class="btn btn-ghost btn-block" type="button" data-action="answer" data-field="time" data-value="skip">${esc(t('q.noTime'))}</button>`;
  } else if (field === 'for') {
    prompt = t('q.for', { title: p.title });
    body = `
      <div class="chips">${store.members.map((m) =>
        `<button class="chip" type="button" data-action="toggle-for" data-id="${esc(m.id)}" aria-pressed="${st.forDraft.includes(m.id)}">${avatar(m, 'xs')}${esc(m.name)}</button>`).join('')}
        <button class="chip" type="button" data-action="for-everyone">${icon('users', { size: 18 })}${esc(t('q.everyone'))}</button>
      </div>
      <button class="btn btn-primary btn-lg btn-block" type="button" data-action="answer-for">${esc(t('continue'))}</button>`;
  } else {
    prompt = t('q.responsible', { title: p.title });
    const people = [me, ...store.members.filter((m) => m.id !== me?.id)].filter(Boolean);
    body = `
      <div class="chips">${people.map((m) =>
        `<button class="chip" type="button" data-action="answer" data-field="responsible" data-value="${esc(m.id)}">${avatar(m, 'xs')}${esc(m.id === me?.id ? t('q.me', { name: m.name }) : m.name)}</button>`).join('')}</div>
      <button class="btn btn-ghost btn-block" type="button" data-action="answer" data-field="responsible" data-value="skip">${esc(t('q.nobody'))}</button>`;
  }

  return `<div class="page flow">
    ${flowTop()}
    ${assistantSays(prompt)}
    <div class="question-card">${body}</div>
    ${soFar(p)}
  </div>`;
}

function heardLine(p) {
  if (p.source === 'photo' && p.evidence) return `<p class="heard">${icon('image')}<span>${esc(t('confirm.fromPhoto', { text: p.evidence }))}</span></p>`;
  if (p.original) return `<p class="heard">${icon(p.source === 'voice' ? 'mic' : 'edit')}<span>${esc(t('confirm.heard', { text: p.original }))}</span></p>`;
  return '';
}

function confirmView() {
  const p = st.current;
  return `<div class="page flow">
    ${flowTop()}
    ${st.noAI ? `<p class="note" style="margin-bottom:1rem">${icon('info')}<span>${esc(t('photo.sampleNote'))}</span></p>` : ''}
    ${assistantSays(t('confirm.title'))}
    <article class="confirm-card" aria-labelledby="confirm-title">
      <div class="confirm-kind">${kindBadge(p.kind, 'lg')}<span class="kind-label">${esc(t(`kind.${p.kind}`))}</span></div>
      <h2 class="confirm-title" id="confirm-title">${esc(p.title)}</h2>
      ${detailRows(p, { guessed: p.guessed, heard: p.heard })}
      ${heardLine(p)}
    </article>
    <div class="flow-actions">
      <button class="btn btn-primary btn-lg btn-block" type="button" data-action="confirm">${icon('check')}<span>${esc(t('confirm.yes'))}</span></button>
      <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="change">${icon('edit')}<span>${esc(t('confirm.change'))}</span></button>
    </div>
  </div>`;
}

function editView() {
  return `<div class="page flow">
    <button class="back-link" type="button" data-action="cancel-edit">${icon('arrow-left')}<span>${esc(t('back'))}</span></button>
    <h1 class="display" style="font-size:2rem;margin-block:.3rem 1.2rem">${esc(t('form.title'))}</h1>
    ${itemFormHTML(st.current, { submitLabel: t('form.save') })}
  </div>`;
}

function doneView() {
  const item = st.lastAdded;
  let href = '#/today';
  let label = t('done.seeToday');
  if (TODO_KINDS.includes(item.kind)) {
    href = '#/reminders';
    label = t('done.seeReminders');
  } else if (item.date && item.date !== today()) {
    href = `#/family?day=${item.date}`;
    label = t('done.seeFamily');
  }
  return `<div class="page flow">
    <div class="done-stage">
      <div class="done-mark">${icon('check')}</div>
      <h1>${esc(t('done.title'))}</h1>
      <p class="lead"><strong>${esc(item.title)}</strong>${item.date || item.time || item.timeLabel ? ` · ${esc(fullWhen(item))}` : ''}</p>
    </div>
    <div class="flow-actions">
      <a class="btn btn-primary btn-lg btn-block" href="${href}">${esc(label)}</a>
      <button class="btn btn-secondary btn-lg btn-block" type="button" data-action="another">${icon('plus')}<span>${esc(t('done.another'))}</span></button>
    </div>
  </div>`;
}

export function render() {
  switch (st.step) {
    case 'input':
      return st.mode === 'speak' ? speakView() : st.mode === 'photo' ? photoView() : typeView();
    case 'thinking': return thinkingView();
    case 'results': return resultsView();
    case 'question': return questionView();
    case 'confirm': return confirmView();
    case 'edit': return editView();
    case 'done': return doneView();
    default: return chooseView();
  }
}

// ---------- actions ----------

export const actions = {
  'type-submit': (form) => {
    const text = String(new FormData(form).get('text') || '').trim();
    if (!text) {
      st.error = t('type.empty');
      refresh();
      return;
    }
    understand(text, st.mode === 'speak' ? 'voice' : 'text');
  },
  example: (el) => understand(el.dataset.text, el.dataset.source === 'voice' ? 'voice' : 'text'),
  paste: () => pasteToAdd(),
  'paste-into': async () => {
    const box = document.getElementById('type-text');
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (box && text) {
        box.value = text.slice(0, 500);
        box.focus();
        return;
      }
    } catch {
      // Permission refused: fall through to the hint.
    }
    toast(t('paste.empty'));
  },
  mic: () => {
    if (st.listening) stopListening();
    else startListening();
  },
  photo: (input) => {
    const file = input.files && input.files[0];
    if (!file) return;
    input.value = '';
    readPhoto(URL.createObjectURL(file));
  },
  'photo-sample': () => readPhoto(sampleFlyerImage(today()), { isSample: true }),
  review: (el) => {
    review(Number(el.dataset.index));
    refresh();
  },
  answer: (el) => answer(el.dataset.field, el.dataset.value),
  'answer-date': (form) => {
    const value = String(new FormData(form).get('date') || '');
    if (value) answer('date', value);
  },
  'answer-time': (form) => {
    const value = String(new FormData(form).get('time') || '');
    if (value) answer('time', value);
  },
  'toggle-for': (el) => {
    const id = el.dataset.id;
    const on = !st.forDraft.includes(id);
    st.forDraft = on ? [...st.forDraft, id] : st.forDraft.filter((x) => x !== id);
    el.setAttribute('aria-pressed', String(on));
  },
  'for-everyone': () => answer('for', store.members.map((m) => m.id)),
  'answer-for': () => answer('for', st.forDraft),
  change: () => {
    st.step = 'edit';
    refresh();
  },
  'cancel-edit': () => {
    st.step = 'confirm';
    refresh();
  },
  'save-form': (form) => {
    const fields = readItemForm(form);
    const problem = formProblem(fields);
    if (problem) {
      showFormError(form, problem);
      return;
    }
    // The person checked every field themselves, so nothing is "guessed" any more.
    Object.assign(st.current, fields, { guessed: [], questions: [], skip: { date: true, time: true, for: true, responsible: true } });
    st.step = 'confirm';
    refresh();
  },
  confirm: async () => {
    const p = st.current;
    if (formProblem(p)) {
      st.step = 'edit';
      refresh();
      return;
    }
    const fields = Object.fromEntries(ITEM_FIELDS.map((k) => [k, p[k]]));
    fields.source = p.source;
    const res = await attempt(() => store.apply(store.repo.addItem(fields)));
    if (!res) return;
    st.added.push(st.index);
    st.lastAdded = { ...fields, id: res.itemId };
    if (st.proposals.length > 1 && st.added.length < st.proposals.length) {
      st.step = 'results';
      toast(t('item.added'));
    } else {
      st.step = 'done';
    }
    refresh();
  },
  another: () => {
    st = fresh();
    go('/add');
  },
};
