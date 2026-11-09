// Preview mode: the family is saved in this browser only (localStorage).
// Used on GitHub Pages and anywhere the Daymate server is not running.
// It offers the same functions as remote.js, so screens don't care which
// one they are talking to.

import { buildSampleFamily, sampleFlyerProposals } from '../core/sample.js';
import { understandText } from '../core/understand.js';
import { ROLES, ACCESS, COLORS, defaultAccess, isManagerFor, nextColor, sanitizeItem, itemProblems } from '../core/family.js';
import { isValidTime } from '../core/dates.js';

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
      return result();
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
