// Who can see and change what.
//
// These rules run on the server, so a family member cannot get around them by
// changing the app in their browser. They match the blueprint:
//   - A parent manages the whole household.
//   - A grandparent or sitter ("helper") sees pickups plus anything they are
//     part of.
//   - A child ("own") sees only their own activities.

export function isInvolved(viewer, item) {
  return item.responsibleId === viewer.id || item.forIds.includes(viewer.id) || item.createdBy === viewer.id;
}

export function canSeeItem(viewer, item) {
  if (viewer.access === 'everything') return true;
  // Helpers (grandparents, sitters) see the pickups they are doing and anything they are part of.
  return isInvolved(viewer, item);
}

/**
 * What a non-manager may put into an item they create or edit.
 * Children ("own") may only plan for themselves and cannot create pickups.
 * Returns an error code, or null when the item is fine.
 */
export function itemWriteProblem(viewer, item) {
  if (viewer.access !== 'own') return null;
  if (item.kind === 'pickup') return 'not_allowed';
  if (item.forIds.some((id) => id !== viewer.id)) return 'not_allowed';
  if (item.responsibleId && item.responsibleId !== viewer.id) return 'not_allowed';
  return null;
}

/** Change the details of an item (title, time, people...). */
export function canEditItem(viewer, item) {
  if (viewer.access === 'everything') return true;
  return item.createdBy === viewer.id || item.responsibleId === viewer.id;
}

/** Tick something off. Anyone who is part of it may do that. */
export function canMarkDone(viewer, item) {
  return canEditItem(viewer, item) || isInvolved(viewer, item);
}

/** Add people, change permissions, export or delete the family's data. */
export function canManageFamily(viewer) {
  return viewer.isManager === true;
}

/** A member as another family member is allowed to see them. */
export function memberView(viewer, member) {
  const self = viewer.id === member.id;
  const manager = canManageFamily(viewer);
  const view = {
    id: member.id,
    name: member.name,
    role: member.role,
    color: member.color,
    isManager: member.isManager,
    joined: member.joined,
  };
  if (self) view.feedToken = member.feedToken;
  if (manager || self) {
    // Access levels, invite codes and contact details are for managers (and the person themselves).
    view.access = member.access;
    view.invited = Boolean(member.inviteCode);
    view.inviteCode = member.inviteCode;
    view.inviteExpiresAt = member.inviteExpiresAt;
  }
  if (manager) view.contact = member.contact;
  return view;
}

function itemView(item) {
  const { householdId, ...rest } = item;
  return rest;
}

/** Everything one person is allowed to see, ready to send to the app. */
export function snapshotFor(viewer, household, members, items) {
  return {
    household: { id: household.id, name: household.name, checkinTime: household.checkinTime, timeZone: household.timeZone, language: household.language },
    members: members.map((m) => memberView(viewer, m)),
    items: items.filter((it) => canSeeItem(viewer, it)).map(itemView),
    meId: viewer.id,
  };
}
