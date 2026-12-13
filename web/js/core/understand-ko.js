// The rules engine for Korean sentences (한국어).
//
// Same promise as the English reader: free, instant, works offline, and never
// invents anything. What it can't tell becomes a question; what it guesses
// (오전/오후 not said) is flagged "Please check".
//
//   "다음 주 금요일 오후 3시에 지민이 치과 예약"  -> appointment, Fri 15:00, for 지민
//   "할머니가 방과 후에 아이들 데리러 가요"        -> pickup, after school, by 할머니, for the kids
//   "매주 목요일 오후 5시 피아노 레슨"             -> event, weekly, 17:00
//
// Korean attaches particles to names (지민이가, 지민이를, 지민은), so people are
// found by name plus an optional particle, and the particle says the role:
// a subject (가/이/께서/는) doing a pickup or task is the person responsible.

import { addDays, weekdayOf, isValidISODate, pad } from './dates.js';
import { buildProposal } from './understand.js';

const WEEKDAY = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };

const PICKUP_RE = /데리러|픽업|태워|데려다|데려오|등원|하원|라이드|마중/;
const APPOINTMENT_RE = /병원|치과|의원|소아과|안과|피부과|진료|예약|검진|접종|예방주사|상담|미용실|머리\s?자르|검사|수술|한의원/;
const REMINDER_RE = /챙기|가져가|가져오|잊지\s?말|기억하|준비물|입고\s?가|제출/;
const TASK_RE = /사\s?오|사다|사기|장보|결제|내기|납부|전화하|신청|청소|빨래|숙제|버리|갖다\s?주|보내기|찾아오|찾으러|주문|등록|예약하기|정리|설거지|준비하기/;

const LABELS = [
  [/방과\s?후|학교\s?끝나고|하교\s?후/, 'afterSchool'],
  [/퇴근\s?(?:후|하고)/, 'afterWork'],
  [/출근\s?전/, 'beforeWork'],
  [/등교\s?전/, 'beforeSchool'],
  [/점심(?:시간)?(?:에|때)?/, 'lunch'],
  [/저녁\s?(?:식사|먹고|먹을\s?때)/, 'dinner'],
  [/자기\s?전|잘\s?시간/, 'bedtime'],
  [/오늘\s?밤/, 'tonight'],
];
const DAYPART = [[/아침에|오전에/, 'morning'], [/오후에/, 'afternoon'], [/저녁에|밤에/, 'evening']];

const GRAND = { grandma: /할머니|외할머니|친할머니/, grandpa: /할아버지|외할아버지|친할아버지/ };
const KIDS_RE = /아이들|애들|아이들을|애들을/;
const ME_RE = /(?:^|\s)(?:내가|제가|나는|저는)(?=\s|$)/;

// Sentence endings that are not part of a title.
const ENDINGS = /\s*(?:이\s?있어요|가\s?있어요|있어요|있어|있음|있습니다|이에요|예요|입니다|이야|야|해요|해야\s?해요?|해야\s?함|해야\s?돼요?|가요|가야\s?해요?|가야\s?돼요?|할게요|할\s?거예요|합니다|하기로\s?했어요)[.!?。]*$/;
const PARTICLE_END = /(?:은|는|이|가|을|를|에|에서|도|요)$/;

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Hour + minute from Korean words, with 오전/오후 if given. */
function toTime(hour, minute, part, guessed) {
  let h = Number(hour);
  const m = Number(minute || 0);
  if (h > 23 || m > 59) return null;
  if (part) {
    if (/오후|저녁|밤|낮/.test(part) && h < 12) h += 12;
    if (/오전|아침|새벽/.test(part) && h === 12) h = 0;
  } else if (h <= 12) {
    // Not said: family plans from 7 to 11 are mornings, 12 to 6 are afternoons.
    if (h >= 1 && h <= 6) h += 12;
    guessed.add('time');
  }
  return `${pad(h)}:${pad(m)}`;
}

/** Find people: names with particles, grandparents, "the kids", "I". */
function findPeople(text, members, meId) {
  const found = [];
  for (const m of members) {
    const names = [m.name];
    const first = m.name.split(/\s+/)[0];
    if (first && first !== m.name) names.push(first);
    if (m.role === 'grandparent') {
      if (/grandma|할머니|nana|granny/i.test(m.name)) names.push('할머니', '외할머니', '친할머니');
      else if (/grandpa|할아버지/i.test(m.name)) names.push('할아버지', '외할아버지', '친할아버지');
    }
    for (const name of names) {
      // A Korean name may be followed by 이 (지민이), then a particle.
      const re = new RegExp(`(${escapeRe(name)})(이)?(께서|이가|가|이는|는|은|이를|를|을|에게|한테|이랑|랑|와|과|이)?(?=\\s|$|[,.])`, 'i');
      const hit = re.exec(text);
      if (hit) {
        found.push({ id: m.id, index: hit.index, text: hit[0], particle: hit[3] || (hit[2] ? '이' : '') });
        break;
      }
    }
  }
  const grandma = members.filter((m) => m.role === 'grandparent');
  if (grandma.length === 1 && !found.some((f) => f.id === grandma[0].id)) {
    const re = new RegExp(`(${GRAND.grandma.source}|${GRAND.grandpa.source})(께서|가|는|를|을|에게|한테)?(?=\\s|$)`);
    const hit = re.exec(text);
    if (hit) found.push({ id: grandma[0].id, index: hit.index, text: hit[0], particle: hit[2] || '' });
  }
  const me = ME_RE.exec(text);
  if (me && meId) found.push({ id: meId, index: me.index, text: me[0].trim(), particle: '가', me: true });
  return found.sort((a, b) => a.index - b.index);
}

export function understandKorean(input, ctx = {}) {
  const original = String(input || '').trim();
  const today = ctx.today;
  const members = ctx.members || [];
  const guessed = new Set();
  const heard = {};
  let s = ` ${original.replace(/\s+/g, ' ')} `;
  const take = (re) => {
    const m = re.exec(s);
    if (m) s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`;
    return m;
  };

  let date = null;
  let repeat = 'none';
  let m;

  // Repeats first ("매주 목요일", "목요일마다", "매일", "평일마다").
  if ((m = take(/매주\s?([일월화수목금토])요일(?:마다)?|([일월화수목금토])요일마다/))) {
    repeat = 'weekly';
    const wd = WEEKDAY[m[1] || m[2]];
    date = addDays(today, (wd - weekdayOf(today) + 7) % 7);
    heard.date = m[0].trim();
  } else if ((m = take(/평일(?:마다|에는)?|주중(?:에)?\s?매일/))) {
    repeat = 'weekdays';
    let d = today;
    while (weekdayOf(d) === 0 || weekdayOf(d) === 6) d = addDays(d, 1);
    date = d;
  } else if ((m = take(/매일|날마다/))) {
    repeat = 'daily';
    date = today;
  }

  // Dates.
  if (!date && (m = take(/(?:(\d{4})년\s?)?(\d{1,2})월\s?(\d{1,2})일/))) {
    const year = m[1] ? Number(m[1]) : Number(today.slice(0, 4));
    let iso = `${year}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
    if (!m[1] && isValidISODate(iso) && iso < today) iso = `${year + 1}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
    if (isValidISODate(iso)) date = iso;
    heard.date = m[0].trim();
  }
  if (!date && (m = take(/(\d{1,2})\/(\d{1,2})(?!\d)/))) {
    const year = Number(today.slice(0, 4));
    let iso = `${year}-${pad(Number(m[1]))}-${pad(Number(m[2]))}`;
    if (isValidISODate(iso) && iso < today) iso = `${year + 1}-${pad(Number(m[1]))}-${pad(Number(m[2]))}`;
    if (isValidISODate(iso)) date = iso;
  }
  if (!date && (m = take(/오늘|금일/))) date = today;
  if (!date && (m = take(/내일/))) date = addDays(today, 1);
  if (!date && (m = take(/모레/))) date = addDays(today, 2);
  if (!date && (m = take(/글피/))) date = addDays(today, 3);
  if (!date && (m = take(/(다음\s?주|담주|이번\s?주|이번)\s?([일월화수목금토])요일/))) {
    const wd = WEEKDAY[m[2]];
    const startOfThisWeek = addDays(today, -weekdayOf(today));
    const base = /다음|담/.test(m[1]) ? addDays(startOfThisWeek, 7) : startOfThisWeek;
    date = addDays(base, wd);
    if (date < today) date = addDays(date, 7);
    heard.date = m[0].trim();
  }
  if (!date && (m = take(/([일월화수목금토])요일/))) {
    const wd = WEEKDAY[m[1]];
    const diff = (wd - weekdayOf(today) + 7) % 7;
    date = addDays(today, diff);
    if (diff === 0) guessed.add('date'); // "금요일" said on a Friday: today or next week?
    heard.date = m[0].trim();
  }
  if (!date && (m = take(/(?<![\d월])(\d{1,2})일(?=\s|에|$)/))) {
    const day = Number(m[1]);
    let iso = `${today.slice(0, 8)}${pad(day)}`;
    if (!isValidISODate(iso) || iso < today) {
      const [y, mo] = today.split('-').map(Number);
      const next = mo === 12 ? `${y + 1}-01` : `${y}-${pad(mo + 1)}`;
      iso = `${next}-${pad(day)}`;
    }
    if (isValidISODate(iso)) date = iso;
    heard.date = m[0].trim();
  }

  // Times: ranges, then single times, then 정오/자정, then labels.
  const PART = '(오전|오후|아침|저녁|밤|낮|새벽)?';
  let time = null;
  let endTime = null;
  if ((m = take(new RegExp(`${PART}\\s?(\\d{1,2})시\\s?(?:(\\d{1,2})분|(반))?\\s?(?:부터|~|-|에서)\\s?${PART}\\s?(\\d{1,2})시\\s?(?:(\\d{1,2})분|(반))?(?:까지)?`)))) {
    time = toTime(m[2], m[4] ? 30 : m[3], m[1], guessed);
    endTime = toTime(m[6], m[8] ? 30 : m[7], m[5] || m[1], new Set());
  } else if ((m = take(new RegExp(`${PART}\\s?(\\d{1,2})시\\s?(?:(\\d{1,2})분|(반))?(?:에|쯤|까지)?`)))) {
    time = toTime(m[2], m[4] ? 30 : m[3], m[1], guessed);
  } else if ((m = take(/(오전|오후)?\s?(\d{1,2}):(\d{2})(?:에|쯤)?/))) {
    time = toTime(m[2], m[3], m[1], guessed);
  } else if ((m = take(/정오/))) {
    time = '12:00';
  } else if ((m = take(/자정/))) {
    time = '00:00';
  }
  let timeLabel = null;
  if (!time) {
    for (const [re, label] of [...LABELS, ...DAYPART]) {
      if ((m = take(new RegExp(`${re.source}(?:에)?`)))) {
        timeLabel = label;
        break;
      }
    }
  } else {
    for (const [re] of LABELS) take(re); // "방과 후 3시" keeps the time
  }

  // Place: "X에서" (the words just before 에서).
  let location = null;
  if ((m = take(/((?:[^\s]+\s){0,2}[^\s]+?)에서(?=\s|$)/))) {
    location = m[1].trim();
  }

  // People and roles.
  const people = findPeople(s, members, ctx.meId);
  const lowerAll = original;
  let kind;
  if (PICKUP_RE.test(lowerAll)) kind = 'pickup';
  else if (/예약하기|예약\s?잡기/.test(lowerAll)) kind = 'task';
  else if (APPOINTMENT_RE.test(lowerAll)) kind = 'appointment';
  else if (REMINDER_RE.test(lowerAll)) kind = 'reminder';
  else if (TASK_RE.test(lowerAll)) kind = 'task';
  else kind = 'event';

  const forIds = new Set();
  let responsibleId = null;
  for (const p of people) {
    const subject = /^(께서|이가|가|이|는|은|이는)$/.test(p.particle);
    if (p.me) {
      if (kind === 'pickup' || kind === 'task' || kind === 'reminder') responsibleId = p.id;
      else forIds.add(p.id);
    } else if (subject && (kind === 'pickup' || kind === 'task') && !responsibleId) {
      responsibleId = p.id;
    } else {
      forIds.add(p.id);
    }
    s = s.replace(p.text, ' ');
  }
  if (KIDS_RE.test(s)) {
    for (const c of members.filter((x) => x.role === 'child')) forIds.add(c.id);
  }

  // Title: what's left, without endings and stray particles.
  let title = s.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) title = title.replace(ENDINGS, '').trim();
  title = title.replace(/^(?:은|는|이|가|에|에서)\s+/, '').replace(/[,.!?]+$/, '').trim();
  title = title.split(' ').map((w, i, all) => (i === all.length - 1 ? w.replace(PARTICLE_END, '') || w : w)).join(' ').trim();
  title = title.replace(/(\S)(?:은|는)\s/, '$1 ').trim();
  if (kind === 'pickup' && /데리러$/.test(title)) title = `${title} 가기`;
  if (kind === 'pickup' && !title.replace(/아이들|애들/g, '').trim()) title = '아이들 데리러 가기';

  return buildProposal(
    { kind, title, date, time, endTime, timeLabel, location, forIds: [...forIds], responsibleId, repeat },
    { members, guessed: [...guessed], heard, source: ctx.source || 'text', original },
  );
}

export const isKorean = (text) => /[가-힣]/.test(String(text || ''));
