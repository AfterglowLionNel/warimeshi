// Locking closes new participation. Archiving makes the entire table read-only.
export function canReadTable(
  userId: string,
  table: { ownerUserId: string | null; isArchived: boolean },
  isMember: boolean,
) {
  return table.ownerUserId === userId || (isMember && !table.isArchived)
}

export function canManageMember(
  userId: string,
  ownerId: string | null,
  member: { userId: string | null; addedByUserId: string | null },
) {
  return (
    ownerId === userId ||
    member.userId === userId ||
    (member.userId === null && member.addedByUserId === userId)
  )
}
