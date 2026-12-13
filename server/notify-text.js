// Words for push notifications, per family language.
// The browser i18n file needs `document`, so the server keeps its own short list.

const TEXT = {
  en: {
    appName: 'Daymate',
    checkinTitle: 'Your family today',
    checkinTitleEvening: 'Your family tomorrow',
    count: (n, evening) => (n === 0 ? `Nothing scheduled ${evening ? 'tomorrow' : 'today'}.` : n === 1 ? `1 thing scheduled ${evening ? 'tomorrow' : 'today'}.` : `${n} things scheduled ${evening ? 'tomorrow' : 'today'}.`),
    at: (title, time) => `${title} at ${time}.`,
    pickup: (name, title, time) => `${name}: ${title}${time ? ` at ${time}` : ''}.`,
    remember: (title) => `Remember: ${title}.`,
    todo: (title) => `Still to do: ${title}.`,
    itemTitle: { appointment: 'Appointment', event: 'Coming up', task: 'To do', reminder: 'Don’t forget', pickup: 'Pickup' },
    soon: (time) => `at ${time}`,
    tomorrow: 'tomorrow',
    today: 'today',
    forWho: (names) => `for ${names}`,
    where: (place) => `at ${place}`,
    timeLabel: { morning: 'in the morning', afternoon: 'in the afternoon', evening: 'in the evening', tonight: 'tonight', beforeSchool: 'before school', afterSchool: 'after school', beforeWork: 'before work', afterWork: 'after work', lunch: 'at lunchtime', dinner: 'at dinnertime', bedtime: 'at bedtime' },
    askTitle: 'Can you take this?',
    askBody: (by, what, note) => `${by} asks: ${what}${note ? ` · “${note}”` : ''}`,
    askYes: (name) => `${name} will take it`,
    askNo: (name) => `${name} can’t take it`,
    askNoBody: (what) => `${what}. It still needs someone.`,
    claimed: (name) => `${name} is taking care of it`,
    pickupStatus: { onway: (name) => `${name} is on the way`, here: (name) => `${name} has arrived`, done: (name, kids) => `${name} picked up ${kids || 'everyone'}` },
    and: 'and',
    weekTitle: 'The week ahead',
    weekBody: (s) => [
      s.total === 1 ? '1 thing planned.' : `${s.total} things planned.`,
      s.unowned ? (s.unowned === 1 ? '1 needs someone to take care of it.' : `${s.unowned} need someone to take care of them.`) : 'Everything has someone.',
      s.clashes ? (s.clashes === 1 ? '1 clash to sort out.' : `${s.clashes} clashes to sort out.`) : '',
      s.busiest ? `Busiest day: ${s.busiestName}.` : '',
    ].filter(Boolean).join(' '),
  },
  es: {
    appName: 'Daymate',
    checkinTitle: 'Tu familia hoy',
    checkinTitleEvening: 'Tu familia mañana',
    count: (n, evening) => (n === 0 ? `Nada programado ${evening ? 'mañana' : 'hoy'}.` : n === 1 ? `1 cosa programada ${evening ? 'mañana' : 'hoy'}.` : `${n} cosas programadas ${evening ? 'mañana' : 'hoy'}.`),
    at: (title, time) => `${title} a las ${time}.`,
    pickup: (name, title, time) => `${name}: ${title}${time ? ` a las ${time}` : ''}.`,
    remember: (title) => `Recuerda: ${title}.`,
    todo: (title) => `Pendiente: ${title}.`,
    itemTitle: { appointment: 'Cita', event: 'Próximamente', task: 'Por hacer', reminder: 'No lo olvides', pickup: 'Recogida' },
    soon: (time) => `a las ${time}`,
    tomorrow: 'mañana',
    today: 'hoy',
    forWho: (names) => `para ${names}`,
    where: (place) => `en ${place}`,
    timeLabel: { morning: 'por la mañana', afternoon: 'por la tarde', evening: 'al anochecer', tonight: 'esta noche', beforeSchool: 'antes del colegio', afterSchool: 'después del colegio', beforeWork: 'antes del trabajo', afterWork: 'después del trabajo', lunch: 'a la hora de comer', dinner: 'a la hora de cenar', bedtime: 'a la hora de dormir' },
    askTitle: '¿Puedes encargarte?',
    askBody: (by, what, note) => `${by} pregunta: ${what}${note ? ` · «${note}»` : ''}`,
    askYes: (name) => `${name} se encarga`,
    askNo: (name) => `${name} no puede`,
    askNoBody: (what) => `${what}. Todavía necesita a alguien.`,
    claimed: (name) => `${name} se encarga`,
    pickupStatus: { onway: (name) => `${name} va en camino`, here: (name) => `${name} ya llegó`, done: (name, kids) => `${name} recogió a ${kids || 'todos'}` },
    and: 'y',
    weekTitle: 'La semana que viene',
    weekBody: (s) => [
      s.total === 1 ? '1 cosa planeada.' : `${s.total} cosas planeadas.`,
      s.unowned ? (s.unowned === 1 ? '1 necesita a alguien que se encargue.' : `${s.unowned} necesitan a alguien que se encargue.`) : 'Todo tiene a alguien.',
      s.clashes ? (s.clashes === 1 ? '1 choque de horarios.' : `${s.clashes} choques de horarios.`) : '',
      s.busiest ? `Día más ocupado: ${s.busiestName}.` : '',
    ].filter(Boolean).join(' '),
  },
  ko: {
    appName: 'Daymate',
    checkinTitle: '오늘 우리 가족',
    checkinTitleEvening: '내일 우리 가족',
    count: (n, evening) => (n === 0 ? `${evening ? '내일' : '오늘'}은 일정이 없어요.` : `${evening ? '내일' : '오늘'} 일정은 ${n}개예요.`),
    at: (title, time) => `${title}: ${time}.`,
    pickup: (name, title, time) => `${name}님: ${title}${time ? ` ${time}` : ''}.`,
    remember: (title) => `기억하세요: ${title}.`,
    todo: (title) => `아직 남은 일: ${title}.`,
    itemTitle: { appointment: '예약', event: '곧 있어요', task: '할 일', reminder: '잊지 마세요', pickup: '픽업' },
    soon: (time) => time,
    tomorrow: '내일',
    today: '오늘',
    forWho: (names) => `${names}님`,
    where: (place) => `@ ${place}`,
    timeLabel: { morning: '아침에', afternoon: '오후에', evening: '저녁에', tonight: '오늘 밤', beforeSchool: '등교 전', afterSchool: '방과 후', beforeWork: '출근 전', afterWork: '퇴근 후', lunch: '점심시간에', dinner: '저녁 식사 때', bedtime: '잘 시간에' },
    askTitle: '이거 맡아 줄 수 있어요?',
    askBody: (by, what, note) => `${by}님의 부탁: ${what}${note ? ` · “${note}”` : ''}`,
    askYes: (name) => `${name}님이 맡기로 했어요`,
    askNo: (name) => `${name}님은 못 한대요`,
    askNoBody: (what) => `${what}. 아직 맡을 사람이 필요해요.`,
    claimed: (name) => `${name}님이 맡았어요`,
    pickupStatus: { onway: (name) => `${name}님이 가는 중이에요`, here: (name) => `${name}님이 도착했어요`, done: (name, kids) => `${name}님이 ${kids || '아이들'}을(를) 데려왔어요` },
    and: '및',
    weekTitle: '다가오는 한 주',
    weekBody: (s) => [
      `계획 ${s.total}개.`,
      s.unowned ? `${s.unowned}개는 맡을 사람이 필요해요.` : '모두 맡은 사람이 있어요.',
      s.clashes ? `겹치는 일정 ${s.clashes}개.` : '',
      s.busiest ? `가장 바쁜 날: ${s.busiestName}.` : '',
    ].filter(Boolean).join(' '),
  },
};

const LOCALES = { en: 'en-US', es: 'es-ES', ko: 'ko-KR' };
const localeOf = (lang) => LOCALES[lang] || 'en-US';

function dayWord(t, lang, date, today) {
  if (!date) return '';
  if (date === today) return t.today;
  const [ty, tm, td] = today.split('-').map(Number);
  const [y, m, d] = date.split('-').map(Number);
  const diff = Math.round((new Date(y, m - 1, d) - new Date(ty, tm - 1, td)) / 86400000);
  if (diff === 1) return t.tomorrow;
  const opts = diff > 1 && diff < 7 ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' };
  return new Intl.DateTimeFormat(localeOf(lang), opts).format(new Date(y, m - 1, d));
}

function joinNames(t, list) {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} ${t.and} ${list[list.length - 1]}`;
}

/** "School pickup · tomorrow at 3:15 PM" */
function whatAndWhen(t, lang, item, today) {
  const bits = [dayWord(t, lang, item.date, today), when(t, lang, item)].filter(Boolean).join(' ');
  return bits ? `${item.title} · ${bits}` : item.title;
}

function fmtTime(lang, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Intl.DateTimeFormat(localeOf(lang), { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m));
}

function when(t, lang, item) {
  if (item.time) return t.soon(fmtTime(lang, item.time));
  if (item.timeLabel) return t.timeLabel[item.timeLabel] || '';
  return '';
}

/**
 * Build { title, body, url, tag } for a notification.
 * kind: 'checkin' | 'item'
 */
export function notificationText(lang, kind, data) {
  const t = TEXT[lang] || TEXT.en;
  const name = (id) => data.members.find((m) => m.id === id)?.name || '';

  if (kind === 'checkin') {
    const ci = data.checkIn;
    const lines = ci.lines.map((line) => {
      const it = line.item;
      switch (line.type) {
        case 'count': return t.count(line.n, line.evening);
        case 'event': return it.time ? t.at(it.title, fmtTime(lang, it.time)) : `${it.title}.`;
        case 'pickup': return t.pickup(name(it.responsibleId), it.title, it.time ? fmtTime(lang, it.time) : '');
        case 'remember': return t.remember(it.title);
        default: return t.todo(it.title);
      }
    });
    return { title: ci.evening ? t.checkinTitleEvening : t.checkinTitle, body: lines.join(' '), url: '#/today', tag: `checkin-${data.today}` };
  }

  if (kind === 'week') {
    const s = data.summary;
    const busiestName = s.busiest
      ? new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' }).format(new Date(`${s.busiest.date}T12:00:00`))
      : '';
    return { title: t.weekTitle, body: t.weekBody({ ...s, busiestName }), url: '#/week', tag: `week-${data.today}` };
  }

  if (kind === 'ask' || kind === 'askYes' || kind === 'askNo' || kind === 'claimed') {
    const item = data.item;
    const what = whatAndWhen(t, lang, item, data.today);
    const by = name(data.byId);
    const url = `#/today?item=${encodeURIComponent(item.id)}${data.date ? `&date=${data.date}` : ''}`;
    if (kind === 'ask') return { title: t.askTitle, body: t.askBody(by, what, data.note), url, tag: `ask-${item.id}` };
    if (kind === 'askYes') return { title: t.askYes(by), body: what, url, tag: `ask-${item.id}` };
    if (kind === 'askNo') return { title: t.askNo(by), body: t.askNoBody(what), url, tag: `ask-${item.id}` };
    return { title: t.claimed(by), body: what, url, tag: `claim-${item.id}` };
  }

  if (kind === 'pickup') {
    const item = data.item;
    const by = name(data.byId);
    const kids = joinNames(t, item.forIds.map(name).filter(Boolean));
    const title = data.status === 'done' ? t.pickupStatus.done(by, kids) : t.pickupStatus[data.status](by);
    const body = [item.title, item.location].filter(Boolean).join(' · ');
    return { title, body, url: '#/today', tag: `pickup-${item.id}-${data.date}` };
  }

  const item = data.item;
  const bits = [when(t, lang, item)];
  if (item.date && item.remind === 'dayBefore') bits.unshift(t.tomorrow);
  if (item.location) bits.push(t.where(item.location));
  if (item.forIds.length && !(item.forIds.length === 1 && item.forIds[0] === item.responsibleId)) {
    bits.push(t.forWho(item.forIds.map(name).filter(Boolean).join(', ')));
  }
  return {
    title: t.itemTitle[item.kind] || t.appName,
    body: [item.title, bits.filter(Boolean).join(' ')].filter(Boolean).join(' · '),
    url: `#/today`,
    tag: `item-${item.id}-${item.date}`,
  };
}
