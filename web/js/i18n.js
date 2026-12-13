// Words and formats for every language Daymate speaks.
//
// - Every piece of text on screen comes from t('key').
// - Dates and times use the browser's Intl formatter, so a family in Madrid
//   sees "16:30" and "lunes", and a family in Ohio sees "4:30 PM".
// - The week starts on the right day for the region.
// - Each language is its own file (i18n-en.js, i18n-es.js, i18n-ko.js).
//   To add one: copy i18n-en.js, translate it, import it here, add it to
//   DICTIONARIES and LANGUAGES. test/i18n.test.js checks the keys match.
// - Right-to-left languages are supported by the layout (the CSS uses
//   logical properties); list a right-to-left language's code in RTL.

import { fromISODate, daysBetween } from './core/dates.js';
import { en } from './i18n-en.js';
import { es } from './i18n-es.js';
import { ko } from './i18n-ko.js';

const DICTIONARIES = { en, es, ko };
const RTL = new Set(['ar', 'he', 'fa', 'ur']);

export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'ko', name: '한국어' },
];

let current = 'en';
let region = 'en-US';

export function initI18n(preferred) {
  const browser = (navigator.languages && navigator.languages[0]) || navigator.language || 'en-US';
  const wanted = preferred || browser.slice(0, 2).toLowerCase();
  setLanguage(DICTIONARIES[wanted] ? wanted : 'en');
}

export function setLanguage(code) {
  current = DICTIONARIES[code] ? code : 'en';
  // Keep the browser's region when it matches the language (en-GB keeps 24-hour time).
  const browser = navigator.language || '';
  region = browser.toLowerCase().startsWith(current) ? browser : ({ es: 'es-ES', ko: 'ko-KR' })[current] || 'en-US';
  document.documentElement.lang = current;
  document.documentElement.dir = dir();
  loadScriptFonts(current);
}

// The app's own fonts have no Hangul. Load Korean fonts only when someone picks Korean.
function loadScriptFonts(code) {
  if (code !== 'ko' || typeof document === 'undefined' || document.getElementById('font-ko')) return;
  const link = document.createElement('link');
  link.id = 'font-ko';
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700&family=Noto+Serif+KR:wght@600&display=swap';
  document.head.appendChild(link);
}

export const lang = () => current;
export const locale = () => region;
export const dir = () => (RTL.has(current) ? 'rtl' : 'ltr');

export function t(key, vars) {
  const text = DICTIONARIES[current][key] ?? en[key] ?? key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name) => (vars[name] ?? m));
}

/** t() for counts: looks up key.zero / key.one / key.other. */
export function tn(key, n, vars = {}) {
  if (n === 0 && (DICTIONARIES[current][`${key}.zero`] || en[`${key}.zero`])) return t(`${key}.zero`, { n, ...vars });
  const form = new Intl.PluralRules(region).select(n) === 'one' ? 'one' : 'other';
  return t(`${key}.${form}`, { n, ...vars });
}

const formatters = new Map();
function formatter(options) {
  const k = region + JSON.stringify(options);
  if (!formatters.has(k)) formatters.set(k, new Intl.DateTimeFormat(region, options));
  return formatters.get(k);
}

const DATE_STYLES = {
  long: { weekday: 'long', month: 'long', day: 'numeric' },
  medium: { weekday: 'short', month: 'short', day: 'numeric' },
  short: { month: 'short', day: 'numeric' },
  weekday: { weekday: 'long' },
  weekdayShort: { weekday: 'short' },
};

export function fmtDate(iso, style = 'long') {
  return formatter(DATE_STYLES[style] || DATE_STYLES.long).format(fromISODate(iso));
}

export function fmtTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return formatter({ hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m));
}

/** "Today", "Tomorrow", "Yesterday", "Friday" (this week) or "Fri, Nov 20". */
export function relativeDay(iso, today, { long = false } = {}) {
  const diff = daysBetween(today, iso);
  if (diff === 0) return t('day.today');
  if (diff === 1) return t('day.tomorrow');
  if (diff === -1) return t('day.yesterday');
  if (diff > 1 && diff < 7) return fmtDate(iso, 'weekday');
  return fmtDate(iso, long ? 'long' : 'medium');
}

/** First day of the week for the region: 0 = Sunday, 1 = Monday. */
export function firstDayOfWeek() {
  try {
    const loc = new Intl.Locale(region);
    const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
    if (info && info.firstDay) return info.firstDay % 7;
  } catch {
    // Older browsers: fall through to a sensible default.
  }
  return /-(US|CA|MX|BR|JP|PH|IL|KR)$/i.test(region) || region === 'en' ? 0 : 1;
}

export function capitalize(s) {
  return s ? s[0].toLocaleUpperCase(region) + s.slice(1) : s;
}
