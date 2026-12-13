// Preview mode: the family is saved in this browser only (localStorage).
// Used on GitHub Pages and anywhere the Daymate server is not running.
// It offers the same functions as remote.js, so screens don't care which
// one they are talking to.

import { buildSampleFamily, sampleFlyerProposals } from '../core/sample.js';
import { understandText } from '../core/understand.js';
import { ROLES, ACCESS, COLORS, PICKUP_STATUS, defaultAccess, isManagerFor, nextColor, sanitizeItem, itemProblems, cleanPhone } from '../core/family.js';
import { isValidTime, isValidISODate, occursOn, todayISO } from '../core/dates.js';
import { parseIcs, eventsToProposals, alreadyPlanned } from '../core/ics-import.js';

const KEY = 'daymate:family:v1';

export class RepoError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function inviteCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const s = [...bytes].map((b) => alphabet[b % 32]).join('');
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const copy = (v) => (v == null ? null : JSON.parse(JSON.stringify(v)));

export function createLocalRepo() {
  let data = null;
  try {
    data = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    data = null;
  }

  const persist = () => {
    try {
      if (data) localStorage.setItem(KEY, JSON.stringify(data));
      else localStorage.removeItem(KEY);
    } catch {
      // Private mode or storage full: keep working in memory.
    }
    return copy(data);
  };
  const result = (extra = {}) => ({ snapshot: persist(), ...extra });
  const requireFamily = () => {
    if (!data) throw new RepoError('signed_out', 401);
  };
  const findMember = (id) => {
    const m = data.members.find((x) => x.id === id);
    if (!m) throw new RepoError('member_not_found', 404);
    return m;
  };
  const findItem = (id) => {
    const it = data.items.find((x) => x.id === id);
    if (!it) throw new RepoError('item_not_found', 404);
    return it;
  };

  const clearAsk = (it) => Object.assign(it, { askTo: null, askBy: null, askAt: null, askNote: null, askDate: null });

  /** One day of a repeating item, or null for a normal item / the whole series. */
  const oneDay = (it, { date, every }) => {
    if ((it.repeat || 'none') === 'none' || every) return null;
    if (!isValidISODate(date) || !occursOn(it, date)) throw new RepoError('date_required', 400);
    return date;
  };

  /** Same as the server: a one-off copy for that day, and the series skips it. */
  const takeOverOneDay = (it, date, responsibleId) => {
    const copyItem = {
      ...copy(it), id: uid(), date, responsibleId, repeat: 'none', repeatUntil: null, skipDates: [], doneDates: [],
      done: false, doneAt: null, doneBy: null, source: 'handoff',
    };
    clearAsk(copyItem);
    data.items.push(copyItem);
    it.skipDates = [...new Set([...(it.skipDates || []), date])].sort();
    return copyItem.id;
  };

  return {
    mode: 'local',
    ai: false,

    async load() {
      return copy(data);
    },

    async createHousehold({ householdName, me, members = [] }) {
      const meName = clean(me?.name, 40);
      if (!meName) throw new RepoError('name_required', 400);
      const meMember = {
        id: uid(), name: meName, role: ROLES.includes(me.role) ? me.role : 'parent',
        color: COLORS[0], access: 'everything', isManager: true, joined: true, invited: false,
      };
      const list = [meMember];
      for (const p of members.slice(0, 20)) {
        const name = clean(p.name, 40);
        if (!name) continue;
        const role = ROLES.includes(p.role) ? p.role : 'other';
        const access = ACCESS.includes(p.access) ? p.access : defaultAccess(role);
        list.push({
          id: uid(), name, role, access, color: nextColor(list),
          isManager: isManagerFor(role, access), joined: false,
          inviteCode: p.invite ? inviteCode() : null, invited: Boolean(p.invite),
        });
      }
      data = {
        household: { id: uid(), name: clean(householdName, 60) || 'Our family', checkinTime: '07:30' },
        members: list,
        items: [],
        meId: meMember.id,
      };
      return result();
    },

    async createSample(today) {
      data = buildSampleFamily(today);
      for (const m of data.members) {
        m.invited = m.id !== data.meId && m.role !== 'child';
        m.inviteCode = m.invited ? inviteCode() : null;
      }
      return result();
    },

    async join() {
      throw new RepoError('local_only');
    },

    async signOut() {
      data = null;
      persist();
      return null;
    },

    async updateHousehold({ name, checkinTime }) {
      requireFamily();
      if (clean(name, 60)) data.household.name = clean(name, 60);
      if (isValidTime(checkinTime)) data.household.checkinTime = checkinTime;
      return result();
    },

    async addMember({ name, role, access, contact, invite }) {
      requireFamily();
      const cleanName = clean(name, 40);
      if (!cleanName) throw new RepoError('name_required', 400);
      const r = ROLES.includes(role) ? role : 'other';
      const a = ACCESS.includes(access) ? access : defaultAccess(r);
      const member = {
        id: uid(), name: cleanName, role: r, access: a, color: nextColor(data.members),
        isManager: isManagerFor(r, a), joined: false,
        inviteCode: invite ? inviteCode() : null, invited: Boolean(invite), contact: clean(contact, 120) || null,
      };
      data.members.push(member);
      return result({ memberId: member.id });
    },

    async updateMember(id, patch) {
      requireFamily();
      const m = findMember(id);
      if (clean(patch.name, 40)) m.name = clean(patch.name, 40);
      if (id !== data.meId) {
        if (ROLES.includes(patch.role)) m.role = patch.role;
        if (ACCESS.includes(patch.access)) m.access = patch.access;
        m.isManager = isManagerFor(m.role, m.access);
      }
      if (COLORS.includes(patch.color)) m.color = patch.color;
      if (patch.contact !== undefined) m.contact = clean(patch.contact, 120) || null;
      if (patch.phone !== undefined) {
        const phone = cleanPhone(patch.phone);
        if (patch.phone && !phone) throw new RepoError('bad_phone', 400);
        m.phone = phone;
      }
      return result();
    },

    async updateMe(patch) {
      requireFamily();
      return this.updateMember(data.meId, { phone: patch.phone });
    },

    async inviteMember(id, { newCode = false } = {}) {
      requireFamily();
      const m = findMember(id);
      if (!m.inviteCode || newCode) m.inviteCode = inviteCode();
      m.invited = true;
      return result({ memberId: id });
    },

    async removeMember(id) {
      requireFamily();
      if (id === data.meId) throw new RepoError('cannot_remove_self', 400);
      findMember(id);
      data.members = data.members.filter((m) => m.id !== id);
      for (const it of data.items) {
        if (it.responsibleId === id) it.responsibleId = null;
        if (it.askTo === id || it.askBy === id) clearAsk(it);
        it.forIds = it.forIds.filter((x) => x !== id);
      }
      return result();
    },

    async addItem(fields) {
      requireFamily();
      const item = sanitizeItem(fields, data.members.map((m) => m.id));
      if (itemProblems(item).length) throw new RepoError('invalid_item', 400);
      const full = {
        ...item, id: uid(), done: false, doneAt: null, doneBy: null,
        source: fields.source || 'form', createdBy: data.meId, createdAt: new Date().toISOString(),
      };
      data.items.push(full);
      return result({ itemId: full.id });
    },

    async updateItem(id, patch) {
      requireFamily();
      const it = findItem(id);
      const onlyDone = Object.keys(patch).every((k) => k === 'done' || k === 'date');
      if (!onlyDone) {
        const merged = sanitizeItem({ ...it, ...patch }, data.members.map((m) => m.id));
        if (itemProblems(merged).length) throw new RepoError('invalid_item', 400);
        Object.assign(it, merged);
      }
      if ('done' in patch) {
        if ((it.repeat || 'none') !== 'none' && patch.date) {
          const set = new Set(it.doneDates || []);
          if (patch.done) set.add(patch.date);
          else set.delete(patch.date);
          it.doneDates = [...set].sort();
        } else if (patch.done !== it.done) {
          it.done = patch.done === true;
          it.doneAt = it.done ? new Date().toISOString() : null;
          it.doneBy = it.done ? data.meId : null;
        }
      }
      return result();
    },

    async removeItem(id, date) {
      requireFamily();
      const it = findItem(id);
      if (date && (it.repeat || 'none') !== 'none') {
        it.skipDates = [...new Set([...(it.skipDates || []), date])].sort();
      } else {
        data.items = data.items.filter((x) => x.id !== id);
      }
      return result();
    },

    // ---------- "can you take this?", "I'll take it" and pickup updates ----------

    async askSomeone(id, { to, note, date, every }) {
      requireFamily();
      const it = findItem(id);
      const target = findMember(to);
      if (target.id === data.meId || target.id === it.responsibleId) throw new RepoError('already_theirs', 400);
      if (target.access === 'own' && (it.kind === 'pickup' || it.kind === 'appointment' || it.forIds.some((x) => x !== target.id))) {
        throw new RepoError('not_allowed', 403);
      }
      it.askTo = target.id;
      it.askBy = data.meId;
      it.askAt = new Date().toISOString();
      it.askNote = clean(note, 140) || null;
      it.askDate = oneDay(it, { date, every });
      return result();
    },

    async cancelAsk(id) {
      requireFamily();
      clearAsk(findItem(id));
      return result();
    },

    async answerAsk(id, accept) {
      requireFamily();
      const it = findItem(id);
      if (it.askTo !== data.meId) throw new RepoError('not_allowed', 403);
      const date = it.askDate;
      clearAsk(it);
      let itemId = id;
      if (accept) itemId = date && (it.repeat || 'none') !== 'none' ? takeOverOneDay(it, date, data.meId) : ((it.responsibleId = data.meId), id);
      return result({ itemId });
    },

    async claim(id, { date, every } = {}) {
      requireFamily();
      const it = findItem(id);
      if (it.responsibleId) throw new RepoError('not_allowed', 403);
      const day = oneDay(it, { date, every });
      clearAsk(it);
      let itemId = id;
      if (day) itemId = takeOverOneDay(it, day, data.meId);
      else it.responsibleId = data.meId;
      return result({ itemId });
    },

    async pickupStatus(id, { status, date }) {
      requireFamily();
      const it = findItem(id);
      if (it.kind !== 'pickup' || it.responsibleId !== data.meId) throw new RepoError('not_allowed', 403);
      if (status !== null && !PICKUP_STATUS.includes(status)) throw new RepoError('bad_status', 400);
      const day = (it.repeat || 'none') === 'none' ? it.date : oneDay(it, { date });
      it.pickupStatus = status;
      it.pickupStatusAt = status ? new Date().toISOString() : null;
      it.pickupStatusDate = status ? day : null;
      it.pickupStatusBy = status ? data.meId : null;
      if (status === 'done') {
        if ((it.repeat || 'none') !== 'none') it.doneDates = [...new Set([...(it.doneDates || []), day])].sort();
        else if (!it.done) Object.assign(it, { done: true, doneAt: new Date().toISOString(), doneBy: data.meId });
      }
      return result();
    },

    // ---------- calendars (preview mode can import a file; links and Google need the server) ----------

    async connectIcs() {
      throw new RepoError('needs_server', 400);
    },

    async importCalendarFile(text, label, filename) {
      requireFamily();
      if (!/BEGIN:VCALENDAR/i.test(String(text || ''))) throw new RepoError('not_a_calendar', 400);
      const parsed = parseIcs(text);
      let zone = 'UTC';
      try {
        zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      } catch {
        zone = 'UTC';
      }
      const name = clean(label || parsed.calendarName || filename || 'Calendar file', 60);
      let conn = (data.connections || []).find((c) => c.kind === 'file' && c.label === name);
      if (conn) Object.assign(conn, { eventCount: parsed.events.length, lastSyncAt: new Date().toISOString() });
      else {
        conn = { id: uid(), kind: 'file', provider: 'other', label: name, status: 'ok', eventCount: parsed.events.length, lastSyncAt: new Date().toISOString() };
        data.connections = [...(data.connections || []), conn];
      }
      data.suggestions = data.suggestions || [];
      data.decidedKeys = data.decidedKeys || [];
      const found = eventsToProposals(parsed.events, {
        today: todayISO(), timeZone: zone, members: data.members.map(({ id, name, role }) => ({ id, name, role })), ownerId: data.meId, days: 120, sourceLabel: conn.label,
      });
      let added = 0;
      for (const { key, proposal } of found) {
        const sourceKey = `file|${key}`;
        if (alreadyPlanned(proposal, data.items) || alreadyPlanned(proposal, data.suggestions.map((s) => s.proposal))
          || data.decidedKeys.includes(sourceKey) || data.suggestions.some((s) => s.sourceKey === sourceKey)) continue;
        data.suggestions.push({ id: uid(), connectionId: conn.id, sourceKey, proposal, createdAt: new Date().toISOString() });
        added++;
      }
      return result({ connectionId: conn.id, added, count: parsed.events.length });
    },

    async syncConnection() {
      requireFamily();
      return result({ added: 0 });
    },

    async removeConnection(id) {
      requireFamily();
      data.connections = (data.connections || []).filter((c) => c.id !== id);
      data.suggestions = (data.suggestions || []).filter((s) => s.connectionId !== id);
      return result();
    },

    async acceptSuggestion(id, overrides = {}) {
      requireFamily();
      const sg = (data.suggestions || []).find((s) => s.id === id);
      if (!sg) throw new RepoError('not_found', 404);
      const res = await this.addItem({ ...sg.proposal, ...(overrides || {}), source: 'calendar' });
      data.suggestions = data.suggestions.filter((s) => s.id !== id);
      data.decidedKeys = [...(data.decidedKeys || []), sg.sourceKey];
      return result({ itemId: res.itemId });
    },

    async acceptAllSuggestions(ids) {
      requireFamily();
      let added = 0;
      for (const sg of [...(data.suggestions || [])]) {
        if (ids && !ids.includes(sg.id)) continue;
        try {
          await this.acceptSuggestion(sg.id);
          added++;
        } catch {
          // stays for the person to fix
        }
      }
      return result({ added });
    },

    async dismissSuggestion(id) {
      requireFamily();
      const sg = (data.suggestions || []).find((s) => s.id === id);
      data.suggestions = (data.suggestions || []).filter((s) => s.id !== id);
      if (sg) data.decidedKeys = [...(data.decidedKeys || []), sg.sourceKey];
      return result();
    },

    async understandText(text, ctx) {
      return { proposals: [understandText(text, ctx)], engine: 'rules' };
    },

    async understandPhoto(_dataUrl, ctx) {
      return { proposals: sampleFlyerProposals(ctx.today, ctx.members), engine: 'sample' };
    },

    async exportAll() {
      requireFamily();
      return { exportedAt: new Date().toISOString(), ...copy(data) };
    },

    async deleteAll() {
      data = null;
      persist();
      return { deleted: true };
    },
  };
}
