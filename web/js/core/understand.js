// The Family Memory Assistant (rule-based version).
//
// Turns a sentence like "Grandpa is picking the kids up after school" into a
// *proposal*: a draft item plus the questions Daymate still needs to ask.
// Nothing here saves anything. The person always confirms first.
//
// Plain JavaScript with no browser APIs, so the same file runs in the app
// (works offline) and on the server (tests and the API import it).
//
// Golden rule from the product blueprint: never pretend to know something
// that was not said. Missing details become questions. Details we had to
// infer (like AM vs PM) are flagged as "guessed" so the person checks them.

import { addDays, weekdayOf, toISODate, isValidISODate, pad } from './dates.js';
import { understandKorean, isKorean } from './understand-ko.js';
import { KINDS, SCHEDULED_KINDS, sanitizeItem } from './family.js';

const WEEKDAYS = {
  sunday: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, weds: 3, wed: 3,
  thursday: 4, thurs: 4, thur: 4, thu: 4, friday: 5, fri: 5, saturday: 6,
};
// Longest spellings first so "thursday" wins over "thu". ("sun"/"sat" are left
// out on purpose: they are everyday words.)
const WEEKDAY_ALT = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday|thurs|thur|thu|tues|tue|weds|wed|mon|fri';

const MONTHS = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5,
  june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8, september: 9, sept: 9, sep: 9,
  october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
};
const MONTH_ALT = 'january|february|march|april|may|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec';

const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

const MONTH_DAY_RE = new RegExp(`\\b(?:on\\s+)?(?:(?:${WEEKDAY_ALT}),?\\s+)?(${MONTH_ALT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4})\\b)?`, 'i');
const DAY_MONTH_RE = new RegExp(`\\b(?:on\\s+)?(?:(?:${WEEKDAY_ALT}),?\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_ALT})\\b\\.?(?:,?\\s+(\\d{4})\\b)?`, 'i');
const NUMERIC_DATE_RE = new RegExp(`\\b(?:on\\s+)?(?:(?:${WEEKDAY_ALT}),?\\s+)?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2}))?\\b`, 'i');
const ORDINAL_RE = new RegExp(`\\b(?:on\\s+)?(?:(?:${WEEKDAY_ALT}),?\\s+)?the\\s+(\\d{1,2})(?:st|nd|rd|th)\\b`, 'i');
const WEEKDAY_RE = new RegExp(`\\b(?:(this coming|this|next|coming|on|every)\\s+)?(${WEEKDAY_ALT})(?:'s|s)?\\b`, 'i');

const AMPM = '(a\\.?\\s?m\\.?|p\\.?\\s?m\\.?)';
const RANGE_RE = new RegExp(`\\b(from|between)?\\s*(\\d{1,2})(?::(\\d{2}))?\\s*${AMPM}?\\s*(-|–|—|to|until|till|and)\\s*(\\d{1,2}|noon|midday|midnight)(?::(\\d{2}))?\\s*${AMPM}?(?![\\w:/])`, 'i');
const COLON_TIME_RE = new RegExp(`(?:\\b(?:at|by|around|about|from)\\s+|@\\s*)?\\b(\\d{1,2}):(\\d{2})\\s*${AMPM}?(?![\\w])`, 'i');
const AMPM_TIME_RE = new RegExp(`(?:\\b(?:at|by|around|about|from)\\s+|@\\s*)?\\b(\\d{1,2})\\s*${AMPM}(?![\\w])`, 'i');
const AT_HOUR_RE = /(?:\b(?:at|around|about)\s+|@\s*)(\d{1,2})(?:\s*o'?clock)?(?![\w:/])/i;
const OCLOCK_RE = /\b(\d{1,2})\s*o'?clock\b/i;
const NOON_RE = /\b(?:at\s+|around\s+)?(noon|midday|midnight)\b/i;
const DAYPART_RE = /\b(?:in the (morning|afternoon|evening)|at (night)|this (morning|afternoon|evening)|(?<=\d\s?)(morning|afternoon|evening|night)|(morning|afternoon|evening|night)\s+at\s+\d)\b/i;

const LABEL_RES = [
  ['afterSchool', /\b(?:right\s+)?after school\b/i],
  ['beforeSchool', /\bbefore school\b/i],
  ['afterWork', /\b(?:right\s+)?after work\b/i],
  ['beforeWork', /\bbefore work\b/i],
  ['lunch', /\b(?:at|around|during|over)\s+lunch(?:\s?time)?\b|\blunch\s?time\b/i],
  ['dinner', /\b(?:at|around|before|after)\s+(?:dinner|supper)(?:\s?time)?\b|\b(?:dinner|supper)\s?time\b/i],
  ['bedtime', /\b(?:at|before)\s+bed\s?time\b|\bbed\s?time\b/i],
  ['morning', /\b(?:first thing\s+)?(?:in the\s+|this\s+)?morning\b/i],
  ['afternoon', /\b(?:in the\s+|this\s+)?afternoon\b/i],
  ['evening', /\b(?:in the\s+|this\s+)?evening\b/i],
];

const PLACE_WORDS = 'community center|rec center|preschool|daycare|school|library|park|gym|pool|church|temple|mosque|synagogue|office|clinic|hospital|field|studio|rink|mall|store|supermarket|pharmacy|home|work|practice';
const COMMON_PLACE_RE = new RegExp(`\\b(?:at|from|in)\\s+((?:the\\s+)?(?:${PLACE_WORDS}))\\b`, 'i');
const NAMED_PLACE_RE = /\b(?:at|in)\s+((?:the\s+)?[A-Z][\w'&.-]*(?:\s+(?:[A-Z0-9][\w'&.-]*|of|the|and|&))*(?:\s+(?:house|place|home|apartment|flat|school|office|studio|gym|park|church))?)/;

const PICKUP_NOUN_RE = /\b(?:pick-?ups?|drop-?offs?|carpool|school run)\b/i;
const APPOINTMENT_RE = /\b(?:appointment|appt|dentist|dental|doctor|pediatrician|orthodontist|check-?up|therapy|therapist|vet|veterinarian|clinic|eye exam|optometrist|haircut|vaccin\w*|flu shot|parent[- ]teacher|conference|counsel\w*|ultrasound|x-?ray|surgery|chiropractor|physio\w*)\b|\bdr\.?\s/i;
const REMINDER_VERB_RE = /^(?:bring|pack|wear|sign(?! up)|return|remember)\b/i;
const BOOKING_VERB_RE = /^(?:book|schedule|make|arrange|set up|call (?:to|about)|ring|phone)\b/i;
const TASK_VERB_RE = /^(?:buy|get|grab|pick up|call|phone|text|email|e-mail|schedule|book|make|pay|order|renew|fill (?:out|in)|clean|wash|do|finish|mail|post|send|submit|register|sign up|cancel|fix|cook|bake|prepare|feed|walk|water|mow|vacuum|shop|write|print|charge|refill|drop off|take out|empty|change|check|find|look for|plan|organi[sz]e|set up|tidy|iron|fold|study|read|wrap|book)\b/i;
const EVENT_NOUN_RE = /\b(?:practice|game|match|tournament|party|birthday|recital|concert|show|play|performance|class|lesson|rehearsal|meeting|trip|dinner|lunch|breakfast|brunch|movie|ceremony|graduation|festival|fair|sleepover|playdate|play date|camp|school|work|shift|wedding|funeral|service|church|mass|visit|holiday|vacation|day off|reunion|bbq|barbecue|picnic|night)\b/i;

const GRAND_WORDS = ['grandma', 'grandpa', 'granny', 'grandmother', 'grandfather', 'gran', 'nana', 'nanna', 'grandad', 'granddad', 'grampa', 'gramps', 'abuela', 'abuelo', 'oma', 'opa', 'nonna', 'nonno', 'lola', 'lolo'];

const VERB_BASE = {
  picking: 'pick', picks: 'pick', dropping: 'drop', drops: 'drop', driving: 'drive', drives: 'drive',
  taking: 'take', takes: 'take', collecting: 'collect', collects: 'collect', getting: 'get', gets: 'get',
  buying: 'buy', buys: 'buy', making: 'make', makes: 'make', bringing: 'bring', brings: 'bring',
  handling: 'handle', handles: 'handle', doing: 'do', does: 'do', going: 'go', goes: 'go',
  calling: 'call', calls: 'call', cooking: 'cook', cooks: 'cook', baking: 'bake', bakes: 'bake',
  walking: 'walk', walks: 'walk', cleaning: 'clean', cleans: 'clean', grabbing: 'grab', grabs: 'grab',
  paying: 'pay', pays: 'pay', packing: 'pack', packs: 'pack', returning: 'return', returns: 'return',
};

const DEFAULT_TITLES = {
  appointment: 'Appointment', event: 'Event', task: 'Something to do',
  reminder: 'Something to remember', pickup: 'Pickup',
};

const CHECKABLE = ['date', 'time', 'location', 'for', 'responsible'];

function escapeRe(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Map a 12-hour reading to 24-hour. Without AM/PM we guess, and say so. */
function to24(hour, minute, ampm, context) {
  if (hour > 23 || minute > 59) return null;
  const hhmm = (h) => `${pad(h)}:${pad(minute)}`;
  if (ampm) {
    const pm = /p/i.test(ampm);
    if (hour > 12) return { time: hhmm(hour), guessed: false };
    let h = hour % 12;
    if (pm) h += 12;
    return { time: hhmm(h), guessed: false };
  }
  if (hour === 0 || hour > 12) return { time: hhmm(hour), guessed: false };
  if (hour === 12) return { time: hhmm(12), guessed: false };
  const evening = /\b(?:dinner|supper|party|movie|night|evening|concert|recital|game night|date night|bedtime)\b/i.test(context);
  const morning = /\b(?:breakfast|morning|drop-?off|before school|bus)\b/i.test(context);
  let pm = hour <= 6;
  if (evening && hour >= 5) pm = true;
  if (morning) pm = false;
  return { time: hhmm(pm ? hour + 12 : hour), guessed: true };
}

function buildAliases(members, meId) {
  const byText = new Map();
  const add = (text, ids, weak) => {
    const key = text.toLowerCase();
    if (!key) return;
    const existing = byText.get(key);
    if (existing) {
      if (existing.ids.join() !== ids.join()) existing.conflict = true;
      existing.weak = existing.weak && weak;
      return;
    }
    byText.set(key, { text: key, ids, weak });
  };
  for (const m of members) {
    const words = m.name.trim().split(/\s+/);
    add(m.name.trim(), [m.id], false);
    if (words.length > 1) for (const w of words) add(w, [m.id], true);
  }
  const grandparents = members.filter((m) => m.role === 'grandparent');
  if (grandparents.length === 1) for (const w of GRAND_WORDS) add(w, [grandparents[0].id], true);

  const aliases = [...byText.values()]
    .filter((a) => !a.conflict)
    .map((a) => ({ ...a, re: new RegExp(`(^|[^\\w])(${escapeRe(a.text)})('s)?(?![\\w])`, 'i') }));

  const kids = members.filter((m) => m.role === 'child').map((m) => m.id);
  if (kids.length) {
    aliases.push({ re: /(^|[^\w])((?:the |both |all the |our |my )?(?:kids|children|little ones))()(?![\w])/i, ids: kids, group: true });
  }
  if (members.length) {
    aliases.push({ re: /(^|[^\w])(everyone|everybody|the whole family|all of us)()(?![\w])/i, ids: members.map((m) => m.id), group: true });
  }
  if (meId) {
    aliases.push({ re: /(^|[^\w])(I|me|myself)()(?![\w])/, ids: [meId], me: true });
  }
  return aliases;
}

function findMentions(text, aliases) {
  const found = [];
  for (const alias of aliases) {
    const re = new RegExp(alias.re.source, alias.re.flags.includes('i') ? 'gi' : 'g');
    let m;
    while ((m = re.exec(text))) {
      // Group 1 is the character before the name (kept out of the match).
      const start = m.index + m[1].length;
      found.push({
        index: start,
        length: m[0].length - m[1].length,
        text: m[2],
        possessive: Boolean(m[3]),
        ids: alias.ids,
        group: Boolean(alias.group),
        me: Boolean(alias.me),
      });
    }
  }
  // Prefer longer matches ("Grandma Rose" over "Rose") and drop overlaps.
  found.sort((a, b) => a.index - b.index || b.length - a.length);
  const result = [];
  let end = -1;
  for (const f of found) {
    if (f.index >= end) {
      result.push(f);
      end = f.index + f.length;
    }
  }
  return result;
}

function toImperative(text) {
  let t = text.trim().replace(/^(\w+)/, (w) => VERB_BASE[w.toLowerCase()] || w);
  t = t.replace(/^(pick|drop)\s+(.+?)\s+(up|off)\b/i, '$1 $3 $2');
  return t;
}

function finishTitle(text, kind) {
  let x = text.replace(/^(?:there(?:'s| is| are)|we have|we've got|we got|i have|it is|it's)\s+/i, '');
  const END = /(?:[\s,;:–—-]+|\s+(?:is|are|am|was|will be|will|on|at|for|by|this|next|the|from|to|in|and|starts?|starting|begins?|happens|of|until|till|around|about|a|an))$/i;
  const START = /^(?:[\s,;:–—-]+|(?:and|on|at|is|are|for|to)\s+)/i;
  let prev;
  do {
    prev = x;
    x = x.replace(END, '').replace(START, '').trim();
  } while (x !== prev);
  if (kind === 'appointment' || kind === 'event' || kind === 'reminder') x = x.replace(/^(?:a|an)\s+/i, '');
  if (kind === 'appointment' || kind === 'event') x = x.replace(/^the\s+/i, '');
  x = x.replace(/\s+,/g, ',').replace(/\s{2,}/g, ' ').trim();
  return x ? x[0].toUpperCase() + x.slice(1) : '';
}

/**
 * Understand one sentence.
 * ctx: { today: 'YYYY-MM-DD', members: [{id, name, role}], meId, locale, source }
 */
export function understandText(input, ctx = {}) {
  const today = isValidISODate(ctx.today) ? ctx.today : toISODate(new Date());
  const members = Array.isArray(ctx.members) ? ctx.members : [];
  const meId = ctx.meId || null;
  const monthFirst = !ctx.locale || /^en(?:-(?:US|CA|PH))?$/i.test(ctx.locale);
  const original = String(input ?? '').trim();
  // Korean has its own reader (particles, 오전/오후, 요일...).
  if (isKorean(original)) return understandKorean(original, { ...ctx, today, members, meId });

  let s = original
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\bI'm\b/gi, 'I am')
    .replace(/\bI'll\b/gi, 'I will')
    .replace(/\bI've\b/gi, 'I have')
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/, '')
    .trim();

  const heard = {};
  const guessed = new Set();
  const forIds = new Set();
  let kindHint = null;
  let responsibleId = null;

  const find = (re) => re.exec(s);
  const cut = (m) => {
    s = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
    return m;
  };
  const take = (re) => {
    const m = find(re);
    return m ? cut(m) : null;
  };

  // 1. How the sentence starts: "Remember to...", "I need to..."
  const lead = take(/^(?:(?:please|hey|ok|okay|so|oh)[,\s]+)*(?:(remember to|remember|don'?t forget to|do not forget to|don'?t forget|remind me to|remind me|make sure to|make sure)|(i need to|i have to|i've got to|i gotta|i should|i must|i will)|(we need to|we have to|we've got to|we gotta|we should|need to|have to))\s+/i);
  if (lead) {
    if (lead[1]) {
      kindHint = 'reminder';
      if (/\bme\b/i.test(lead[1])) responsibleId = meId;
    } else if (lead[2]) {
      kindHint = 'task';
      responsibleId = meId;
    } else {
      kindHint = 'task';
    }
  }

  const aliases = buildAliases(members, meId);

  // "Remind Emma to bring her uniform"
  const remindOther = find(/^remind\s+(.+?)\s+to\s+/i);
  if (remindOther) {
    const who = findMentions(remindOther[1], aliases).filter((mt) => !mt.me);
    if (who.length) {
      cut(remindOther);
      kindHint = 'reminder';
      for (const id of who[0].ids) forIds.add(id);
      if (who[0].ids.length === 1) responsibleId = who[0].ids[0];
    }
  }

  // 2. The day. Explicit dates first, then relative words.
  let date = null;
  const setDate = (iso, text, isGuess = false) => {
    if (date || !iso) return;
    date = iso;
    heard.date = text.trim();
    if (isGuess) guessed.add('date');
  };
  const monthDay = (month, day, yearText, text) => {
    const thisYear = Number(today.slice(0, 4));
    let year = yearText ? Number(yearText.length === 2 ? `20${yearText}` : yearText) : thisYear;
    let iso = `${year}-${pad(month)}-${pad(day)}`;
    if (!isValidISODate(iso)) return;
    if (!yearText && iso < today) {
      year += 1;
      iso = `${year}-${pad(month)}-${pad(day)}`;
      if (!isValidISODate(iso)) return;
    }
    setDate(iso, text);
  };

  let tonight = false;
  let repeat = 'none';
  let m;
  // Repeats: "every day", "weekdays", "every Tuesday" / "Tuesdays" (below)
  if ((m = take(/\b(?:every ?day|each day|daily)\b/i))) {
    repeat = 'daily';
    heard.repeat = m[0];
  } else if ((m = take(/\b(?:every (?:weekday|school day)|on (?:weekdays|school days)|weekdays|school days)\b/i))) {
    repeat = 'weekdays';
    heard.repeat = m[0];
  } else if ((m = take(/\b(?:every week|weekly|each week)\b/i))) {
    repeat = 'weekly';
    heard.repeat = m[0];
  }
  if ((m = take(/\b(?:on\s+)?(?:the\s+)?day after tomorrow\b/i))) setDate(addDays(today, 2), m[0]);
  if (!date && (m = take(/\btonight\b/i))) {
    tonight = true;
    setDate(today, m[0]);
  }
  if (!date && (m = take(/\b(?:later\s+)?today\b/i))) setDate(today, m[0]);
  if (!date && (m = take(/\b(?:tomorrow|tmrw|tmr|tomorow|tommorow|tommorrow)\b/i))) setDate(addDays(today, 1), m[0]);
  if (!date && (m = take(/\bin\s+(\d{1,2}|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\s+(days?|weeks?)\b/i))) {
    const n = NUMBER_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
    setDate(addDays(today, /week/i.test(m[2]) ? n * 7 : n), m[0]);
  }
  const deadline = /\b(?:by|before|no later than|due)\s+(?=(?:the\s+)?(?:\d|[A-Za-z]))/i.test(s);
  if (!date && (m = take(MONTH_DAY_RE))) monthDay(MONTHS[m[1].toLowerCase()], Number(m[2]), m[3], m[0]);
  if (!date && (m = take(DAY_MONTH_RE))) monthDay(MONTHS[m[2].toLowerCase()], Number(m[1]), m[3], m[0]);
  if (!date && (m = take(NUMERIC_DATE_RE))) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    monthDay(monthFirst ? a : b, monthFirst ? b : a, m[3], m[0]);
  }
  if ((m = take(/\b(?:by|before|no later than|due)\s*$/i))) heard.deadline = m[0];
  if (!date && (m = take(ORDINAL_RE))) {
    const day = Number(m[1]);
    let [y, mo] = today.split('-').map(Number);
    if (day < Number(today.slice(8))) {
      mo += 1;
      if (mo > 12) { mo = 1; y += 1; }
    }
    const iso = `${y}-${pad(mo)}-${pad(day)}`;
    if (isValidISODate(iso)) setDate(iso, m[0]);
  }
  if ((m = take(WEEKDAY_RE))) {
    if (!date) {
      const qualifier = (m[1] || '').toLowerCase();
      const target = WEEKDAYS[m[2].toLowerCase()];
      let diff = (target - weekdayOf(today) + 7) % 7;
      let isGuess = diff === 0 && qualifier !== 'this'; // "on Sunday" said on a Sunday: today or next week?
      if (qualifier === 'next') {
        diff = diff === 0 ? 7 : diff + 7;
        isGuess = true;
      }
      // "every Tuesday" / "Tuesdays" (but not "Tuesday's") means it repeats weekly.
      if (qualifier === 'every' || (/s$/i.test(m[0]) && !/'s$/i.test(m[0]))) {
        repeat = 'weekly';
        heard.repeat = m[0];
      }
      setDate(addDays(today, diff), m[0], isGuess);
    }
  }
  if (!date && (m = take(/\b(?:this\s+|next\s+|on the\s+|the\s+)?weekend\b/i))) {
    const wd = weekdayOf(today);
    const diff = wd === 6 || wd === 0 ? 0 : 6 - wd;
    setDate(addDays(today, /next/i.test(m[0]) ? diff + 7 : diff), m[0], true);
  }
  if (!date && (m = take(/\bnext week\b/i))) heard.date = m[0];
  if (!date && repeat === 'daily') setDate(today, heard.repeat);
  if (!date && repeat === 'weekdays') {
    let d = today;
    while (weekdayOf(d) === 0 || weekdayOf(d) === 6) d = addDays(d, 1);
    setDate(d, heard.repeat);
  }

  // 3. The time.
  let time = null;
  let endTime = null;
  const setTime = (result, text) => {
    if (!result || time) return;
    time = result.time;
    heard.time = text.trim();
    if (result.guessed) guessed.add('time');
  };
  const dayPart = find(DAYPART_RE);
  const partWord = dayPart ? (dayPart[1] || dayPart[2] || dayPart[3] || dayPart[4] || dayPart[5]).toLowerCase() : tonight ? 'night' : null;
  const partAmpm = partWord ? (partWord === 'morning' ? 'am' : 'pm') : null;

  const range = find(RANGE_RE);
  if (range) {
    const [, word, h1, m1, ap1, sep, h2raw, m2, ap2raw] = range;
    const wordHour = { noon: 12, midday: 12, midnight: 0 }[h2raw.toLowerCase()];
    const h2 = wordHour != null ? String(wordHour) : h2raw;
    const ap2 = wordHour != null ? (wordHour === 12 ? 'pm' : 'am') : ap2raw;
    const marked = word || m1 || ap1 || m2 || ap2;
    // A bare "7-9" counts too, unless it is clearly about ages or grades.
    const bareDash = /^[-–—]$/.test(sep) && Number(h1) <= 12 && Number(h2) <= 12
      && !/\b(?:ages?|grades?|kids|sizes?)\s*$/i.test(s.slice(0, range.index));
    const plausible = (marked || bareDash) && (sep.toLowerCase() !== 'and' || /between/i.test(word || ''));
    if (plausible) {
      let startAp = ap1 || null;
      if (!startAp && ap2 && Number(h1) <= Number(h2)) startAp = ap2;
      if (!startAp && ap2 && Number(h1) > Number(h2) && Number(h1) < 12) startAp = 'am';
      const start = to24(Number(h1), Number(m1 || 0), startAp || partAmpm, original);
      let end = to24(Number(h2), Number(m2 || 0), ap2 || null, original);
      if (start && end && !ap2 && end.time <= start.time && Number(h2) < 12) {
        end = to24(Number(h2), Number(m2 || 0), 'pm', original);
      }
      if (start && end) {
        cut(range);
        setTime(start, range[0]);
        if (end.time > start.time) endTime = end.time;
      }
    }
  }
  if (!time && (m = take(COLON_TIME_RE))) setTime(to24(Number(m[1]), Number(m[2]), m[3] || partAmpm, original), m[0]);
  if (!time && (m = take(AMPM_TIME_RE))) setTime(to24(Number(m[1]), 0, m[2], original), m[0]);
  if (!time && (m = take(NOON_RE))) setTime({ time: /midnight/i.test(m[1]) ? '00:00' : '12:00', guessed: false }, m[0]);
  if (!time && (m = take(AT_HOUR_RE))) setTime(to24(Number(m[1]), 0, partAmpm, original), m[0]);
  if (!time && (m = take(OCLOCK_RE))) setTime(to24(Number(m[1]), 0, partAmpm, original), m[0]);
  if (time && dayPart && partAmpm) take(DAYPART_RE);

  // 4. Vague times ("after school") - kept as words, never turned into a fake clock time.
  let timeLabel = null;
  for (const [label, re] of LABEL_RES) {
    const found = take(re);
    if (found && !time && !timeLabel) {
      timeLabel = label;
      heard.time = found[0].trim();
    }
  }
  if (!time && !timeLabel && tonight) timeLabel = 'tonight';

  // 5. The place.
  let location = null;
  const namedPlace = find(NAMED_PLACE_RE);
  if (namedPlace) {
    const words = namedPlace[1].replace(/\s+(?:of|the|and|&)$/i, '').trim();
    const firstWord = words.replace(/^the\s+/i, '').split(/\s+/)[0].toLowerCase();
    const isDateWord = firstWord in WEEKDAYS || firstWord in MONTHS || ['today', 'tomorrow', 'tonight', 'i'].includes(firstWord);
    if (!isDateWord) {
      cut(namedPlace);
      location = words;
      heard.location = namedPlace[0].trim();
    }
  }
  if (!location && (m = take(COMMON_PLACE_RE))) {
    location = m[1];
    heard.location = m[0].trim();
  }

  // 6. The people: who it is for, and who is taking care of it.
  let mentions = findMentions(s, aliases);
  let first = mentions[0];
  let titleText = s;
  let subjectUsed = false;

  // "James, can you pick up Emma at 6?" -> James is responsible, the rest is the task.
  const askRe = /^([^,]{1,40}),\s*(?:can|could|would|will) you\s+(?:please\s+)?/i;
  const ask = askRe.exec(s);
  if (ask && first && first.index === 0 && first.length === ask[1].length && first.ids.length === 1 && !first.me) {
    responsibleId = first.ids[0];
    s = s.slice(ask[0].length).replace(/\?+$/, '').trim();
    mentions = findMentions(s, aliases);
    first = mentions[0];
    titleText = s;
  }

  // "Emma and Leo have early dismissal": treat the pair as one subject.
  let subjectLength = first ? first.length : 0;
  let subjectIds = first ? [...first.ids] : [];
  let subjectMentions = first ? [first] : [];
  if (first && first.index === 0 && !first.possessive) {
    const pair = /^\s+(?:and|&|y)\s+/i.exec(s.slice(first.length));
    const second = pair && mentions.find((mt) => mt.index === first.length + pair[0].length && !mt.me);
    if (second) {
      subjectLength = second.index + second.length;
      subjectIds = [...new Set([...first.ids, ...second.ids])];
      subjectMentions = [first, second];
    }
  }

  if (first && first.index === 0) {
    const after = s.slice(subjectLength);
    let mm;
    if (first.possessive) {
      // "Emma's dentist appointment"
      for (const id of first.ids) forIds.add(id);
      titleText = after;
      subjectUsed = true;
    } else if ((mm = /^\s+(?:is|are|am|will be|will|can|could|should|has to|have to|needs to|need to|must|is going to|are going to|am going to|gonna)\s+(?=\w)/i.exec(after))) {
      const rest = after.slice(mm[0].length);
      // "James is working late", "Grandma is coming over", "Emma is sick": the subject is who it is FOR.
      // "Grandpa is picking the kids up", "Emma needs to bring her uniform": the subject is responsible.
      const states = /^(?:working|coming|going|staying|visiting|away|off|sick|ill|home|out|busy|travel+ing|on|at|in|back|leaving|arriving|flying|driving (?:to|down|up|back)|having|hosting|getting|starting|finishing|graduating|performing|playing|competing|swimming|dancing|singing)\b/i;
      if (states.test(rest) || subjectIds.length > 1) {
        for (const id of subjectIds) forIds.add(id);
        titleText = rest;
      } else {
        if (subjectIds.length === 1) responsibleId = subjectIds[0];
        titleText = toImperative(rest);
      }
      subjectUsed = true;
    } else if ((mm = /^\s+(?:has got|have got|has|have|got)\s+(?:(?:a|an|the|her|his|their|our|my)\s+)?/i.exec(after))) {
      // "Emma has a dentist appointment", "Emma and Leo have early dismissal"
      for (const id of subjectIds) forIds.add(id);
      titleText = after.slice(mm[0].length);
      subjectUsed = true;
    } else if (/^\s+(?:picks|drops|drives|takes|brings|gets|buys|makes|collects|handles|does)\b/i.test(after)) {
      // "Grandpa picks up the kids"
      if (subjectIds.length === 1) responsibleId = subjectIds[0];
      titleText = toImperative(after);
      subjectUsed = true;
    }
  }
  for (const mt of mentions) {
    if (subjectUsed && subjectMentions.includes(mt)) continue;
    if (mt.me) continue; // "remind me", "with me": not enough to assign anyone
    for (const id of mt.ids) if (id !== responsibleId) forIds.add(id);
  }

  // 7. What kind of thing is it?
  const lowerAll = original.toLowerCase();
  const titleLower = titleText.trim().toLowerCase();
  const personObject = mentions.some((mt) => !(subjectUsed && subjectMentions.includes(mt)) && !mt.me);
  let kind;
  if (PICKUP_NOUN_RE.test(lowerAll) || (/^(?:pick|drop|collect)\b/.test(titleLower) && personObject)) kind = 'pickup';
  else if (BOOKING_VERB_RE.test(titleLower) || kindHint === 'task') kind = 'task'; // "Book a haircut" is a job, not the haircut
  else if (APPOINTMENT_RE.test(lowerAll)) kind = 'appointment';
  else if (/^(?:drive|take|walk)\b/.test(titleLower) && personObject) kind = 'pickup';
  else if (kindHint === 'reminder' || REMINDER_VERB_RE.test(titleLower)) kind = 'reminder';
  else if (kindHint === 'task' || TASK_VERB_RE.test(titleLower)) kind = 'task';
  else if (EVENT_NOUN_RE.test(lowerAll) || date || time) kind = 'event';
  else kind = 'task';

  if (kind === 'reminder' && /^sign\s.*\sup(?:\s|$)/i.test(titleLower)) kind = 'task';
  const title = finishTitle(titleText.replace(/\s+(?:by|before|no later than|due)\s*$/i, '').replace(/\s+(?:night|morning|afternoon|evening)\s*$/i, ''), kind);
  void deadline;

  return buildProposal(
    { kind, title, date, time, endTime, timeLabel, location, forIds: [...forIds], responsibleId, repeat },
    { members, guessed: [...guessed], heard, source: ctx.source || 'text', original },
  );
}

/**
 * Wrap raw fields (from the rules above, or from the AI reader) into a
 * proposal: sanitized fields + what was guessed + which questions remain.
 */
export function buildProposal(raw, { members = [], guessed = [], heard = {}, source = 'text', original = '', evidence = '' } = {}) {
  const item = sanitizeItem(raw, members.map((mem) => mem.id));
  if (!item.title) item.title = DEFAULT_TITLES[item.kind];
  const proposal = {
    ...item,
    guessed: [...new Set(guessed)].filter((f) => CHECKABLE.includes(f)),
    heard: { ...heard },
    source,
    original,
    evidence: typeof evidence === 'string' ? evidence.slice(0, 300) : '',
    skip: {},
  };
  proposal.questions = openQuestions(proposal);
  return proposal;
}

/** The follow-up questions still needed before this can be confirmed. */
export function openQuestions(p) {
  const q = [];
  const skip = p.skip || {};
  if (!p.date && !skip.date) q.push('date');
  if (SCHEDULED_KINDS.includes(p.kind) && !p.time && !p.timeLabel && !skip.time) q.push('time');
  if ((p.kind === 'appointment' || p.kind === 'event') && p.forIds.length === 0 && !skip.for) q.push('for');
  if (p.kind !== 'appointment' && p.kind !== 'event' && !p.responsibleId && !skip.responsible) q.push('responsible');
  return q;
}

export { KINDS };
