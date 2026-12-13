// A believable sample family, so people testing the prototype see a full day
// right away. Dates are relative to "today", so the sample never goes stale.

import { addDays, weekdayOf, fromISODate } from './dates.js';
import { buildProposal } from './understand.js';

export function buildSampleFamily(today) {
  const d = (n) => addDays(today, n);
  const members = [
    { id: 'sarah', name: 'Sarah', role: 'parent', color: 'sage', access: 'everything', isManager: true, joined: true, phone: '555-0101' },
    { id: 'james', name: 'James', role: 'parent', color: 'sky', access: 'everything', isManager: true, joined: true, phone: '555-0102' },
    { id: 'emma', name: 'Emma', role: 'child', color: 'rose', access: 'own', isManager: false, joined: false },
    { id: 'leo', name: 'Leo', role: 'child', color: 'butter', access: 'own', isManager: false, joined: false },
    { id: 'rose', name: 'Grandma Rose', role: 'grandparent', color: 'lilac', access: 'helper', isManager: false, joined: true, phone: '555-0105' },
  ];

  const item = (id, fields) => ({
    id,
    kind: 'event', title: '', date: null, time: null, endTime: null, timeLabel: null,
    location: null, forIds: [], responsibleId: null, remind: 'none', notes: null,
    done: false, doneAt: null, doneBy: null, source: 'sample', createdBy: 'sarah',
    ...fields,
  });

  const items = [
    // Today
    item('i1', { kind: 'pickup', title: 'School drop-off', date: d(0), time: '08:15', location: 'Lincoln Elementary', forIds: ['emma', 'leo'], responsibleId: 'james' }),
    item('i2', { kind: 'event', title: 'Work', date: d(0), time: '09:00', endTime: '17:00', location: 'Downtown office', forIds: ['james'] }),
    item('i3', { kind: 'appointment', title: 'Dentist checkup', date: d(0), time: '10:30', endTime: '11:15', location: 'Bright Smile Dental', forIds: ['emma'], responsibleId: 'sarah', remind: 'before30' }),
    item('i4', { kind: 'pickup', title: 'School pickup', date: d(0), time: '15:15', location: 'Lincoln Elementary', forIds: ['emma', 'leo'], responsibleId: 'rose', remind: 'before30' }),
    item('i5', { kind: 'event', title: 'Soccer practice', date: d(0), time: '16:30', endTime: '17:45', location: 'Riverside Park, Field 3', forIds: ['emma'], responsibleId: 'sarah' }),
    item('r1', { kind: 'reminder', title: 'Bring the dentist forms', date: d(0), responsibleId: 'sarah', forIds: ['emma'], remind: 'morningOf' }),
    item('r2', { kind: 'reminder', title: 'Pack the soccer uniform', date: d(0), responsibleId: 'emma', forIds: ['emma'] }),
    item('t1', { kind: 'task', title: 'Pick up groceries', date: d(0), timeLabel: 'afterWork', responsibleId: 'james' }),
    item('t2', { kind: 'task', title: 'Pay the water bill', date: d(0), responsibleId: 'sarah', done: true, doneAt: `${d(0)}T08:05:00`, doneBy: 'sarah' }),
    // Yesterday, still open
    item('r3', { kind: 'reminder', title: 'Sign the reading log', date: d(-1), responsibleId: 'james', forIds: ['emma'] }),
    // Coming up. James has work tomorrow during Grandma's eye appointment, so he has asked Sarah to take it.
    item('i6', {
      kind: 'appointment', title: 'Eye doctor', date: d(1), time: '11:00', location: 'Northside Eye Clinic', forIds: ['rose'], responsibleId: 'james',
      askTo: 'sarah', askBy: 'james', askNote: 'I have a client meeting at 11', createdBy: 'james',
    }),
    item('i11', { kind: 'event', title: 'Work', date: d(1), time: '09:00', endTime: '17:00', location: 'Downtown office', forIds: ['james'], createdBy: 'james' }),
    item('i12', { kind: 'pickup', title: 'Swim practice pickup', date: d(3), time: '17:30', location: 'Westside Pool', forIds: ['leo'] }),
    item('i7', { kind: 'event', title: 'Piano lesson', date: d(1), time: '17:00', endTime: '17:45', location: "Ms. Lee's studio", forIds: ['leo'], responsibleId: 'rose' }),
    item('r4', { kind: 'reminder', title: 'Return the field trip permission slip', date: d(1), responsibleId: 'leo', forIds: ['leo'], remind: 'morningOf' }),
    item('t3', { kind: 'task', title: "Buy a present for Mia's party", date: d(2), responsibleId: 'sarah', forIds: ['emma'] }),
    item('i8', { kind: 'pickup', title: 'School pickup', date: d(2), time: '15:15', location: 'Lincoln Elementary', forIds: ['emma', 'leo'], responsibleId: 'rose' }),
    item('i9', { kind: 'event', title: 'Family movie night', date: d(5), time: '19:00', endTime: '21:00', location: 'Home', forIds: ['sarah', 'james', 'emma', 'leo', 'rose'] }),
    item('i10', { kind: 'event', title: "Mia's birthday party", date: d(6), time: '14:00', endTime: '16:00', location: 'Jump Zone', forIds: ['emma'], responsibleId: 'james' }),
    // No date yet
    item('t4', { kind: 'task', title: "Schedule Leo's dentist cleaning", responsibleId: 'sarah', forIds: ['leo'] }),
    item('t5', { kind: 'task', title: 'Renew the library cards' }),
  ];

  return {
    household: { id: 'sample', name: 'The Park family', checkinTime: '07:30' },
    members,
    items,
    meId: 'sarah',
  };
}

/** The next Thursday at least three days away (a typical flyer date). */
function flyerDate(today) {
  let diff = (4 - weekdayOf(today) + 7) % 7;
  if (diff < 3) diff += 7;
  return addDays(today, diff);
}

/**
 * What Daymate "reads" from the sample school flyer when the AI reader is not
 * connected. The flyer never says which child it is for, so Daymate has to ask.
 */
export function sampleFlyerProposals(today, members) {
  const date = flyerDate(today);
  const evidence = 'Lincoln Elementary · Fall Family Concert · 6:30–7:30 PM · School gym · Please bring a canned food donation';
  return [
    buildProposal(
      { kind: 'event', title: 'Fall Family Concert', date, time: '18:30', endTime: '19:30', location: 'Lincoln Elementary gym' },
      { members, source: 'photo', evidence },
    ),
    buildProposal(
      { kind: 'reminder', title: 'Bring a canned food donation', date },
      { members, source: 'photo', evidence },
    ),
  ];
}

/** The sample flyer itself, drawn as an SVG data URL. */
export function sampleFlyerImage(today) {
  const date = fromISODate(flyerDate(today));
  const dateText = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(date);
  const note = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#3a4a3f"><ellipse cx="0" cy="0" rx="13" ry="10" transform="rotate(-20)"/><rect x="10" y="-62" width="5" height="62"/><path d="M15 -62 q22 8 18 34 q-4 -18 -18 -20z"/></g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" width="600" height="800">
  <rect width="600" height="800" fill="#e9e2d2"/>
  <rect x="40" y="36" width="520" height="728" rx="6" fill="#fffaf0" transform="rotate(-1.2 300 400)"/>
  <g transform="rotate(-1.2 300 400)" font-family="Georgia, serif" text-anchor="middle" fill="#2f3531">
    <rect x="40" y="36" width="520" height="120" fill="#b9cdb6"/>
    <text x="300" y="88" font-size="26" letter-spacing="4" font-family="Arial, sans-serif" font-weight="700">LINCOLN ELEMENTARY</text>
    <text x="300" y="126" font-size="20" font-family="Arial, sans-serif">Music Department presents</text>
    ${note(150, 260, 1.1)}${note(450, 240, 0.9)}${note(500, 330, 0.7)}
    <text x="300" y="250" font-size="54" font-style="italic">Fall Family</text>
    <text x="300" y="318" font-size="68" font-weight="700">Concert</text>
    <line x1="140" y1="360" x2="460" y2="360" stroke="#c9a77c" stroke-width="3"/>
    <text x="300" y="420" font-size="34" font-weight="700">${dateText}</text>
    <text x="300" y="468" font-size="30">6:30 – 7:30 PM</text>
    <text x="300" y="512" font-size="26" fill="#55605a">School gym</text>
    <rect x="96" y="566" width="408" height="120" rx="14" fill="#f3e3cb"/>
    <text x="300" y="610" font-size="22" font-family="Arial, sans-serif" font-weight="700">Please bring a canned food</text>
    <text x="300" y="640" font-size="22" font-family="Arial, sans-serif" font-weight="700">donation for our food bank.</text>
    <text x="300" y="670" font-size="18" font-family="Arial, sans-serif" fill="#55605a">All families welcome!</text>
  </g>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
