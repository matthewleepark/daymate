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
  },
};

function fmtTime(lang, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-ES' : 'en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m));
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
