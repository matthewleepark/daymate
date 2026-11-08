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
  if (viewer.access === 'helper') return item.kind === 'pickup' || isInvolved(viewer, item);
  return isInvolved(viewer, item);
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
  return {
    id: member.id,
    name: member.name,
    role: member.role,
    color: member.color,
    access: member.access,
    isManager: member.isManager,
    joined: member.joined,
    invited: Boolean(member.inviteCode),
    // Invite codes and contact details are only shown to managers (and to the person themselves).
    inviteCode: manager || self ? member.inviteCode : undefined,
    contact: manager ? member.contact : undefined,
  };
}

function itemView(item) {
  const { householdId, ...rest } = item;
  return rest;
}

/** Everything one person is allowed to see, ready to send to the app. */
export function snapshotFor(viewer, household, members, items) {
  return {
    household: { id: household.id, name: household.name, checkinTime: household.checkinTime },
    members: members.map((m) => memberView(viewer, m)),
    items: items.filter((it) => canSeeItem(viewer, it)).map(itemView),
    meId: viewer.id,
  };
}
