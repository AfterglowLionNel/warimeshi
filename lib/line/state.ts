import "server-only"
import { and, desc, eq, lt, or } from "drizzle-orm"
import { db } from "@/lib/db"
import { lineEvents, lineGroups, lineUserState, tableMembers, tables } from "@/lib/db/schema"

// LINE で選んでいる会計、グループとのつながり、届いた出来事の記録。

/** 初めて届いた出来事なら true。LINE が同じ出来事を送り直したときは false。 */
export async function firstDelivery(webhookEventId: string) {
  const inserted = await db
    .insert(lineEvents)
    .values({ webhookEventId })
    .onConflictDoNothing()
    .returning({ id: lineEvents.webhookEventId })
  if (Math.random() < 0.02)
    await db.delete(lineEvents).where(lt(lineEvents.createdAt, new Date(Date.now() - 7 * 86400000)))
  return inserted.length > 0
}

/** 選んでいる会計。参加していない会計や、幹事以外から見たアーカイブ済みの会計は選んでいないことにする。 */
export async function currentTableId(userId: string) {
  const [row] = await db
    .select({ tableId: lineUserState.currentTableId })
    .from(lineUserState)
    .innerJoin(tables, eq(tables.id, lineUserState.currentTableId))
    .innerJoin(
      tableMembers,
      and(eq(tableMembers.tableId, tables.id), eq(tableMembers.userId, userId)),
    )
    .where(
      and(
        eq(lineUserState.userId, userId),
        or(eq(tables.isArchived, false), eq(tables.ownerUserId, userId)),
      ),
    )
    .limit(1)
  return row?.tableId ?? null
}

export async function setCurrentTable(userId: string, tableId: string | null) {
  await db
    .insert(lineUserState)
    .values({ userId, currentTableId: tableId, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: lineUserState.userId,
      set: { currentTableId: tableId, updatedAt: new Date() },
    })
}

export async function groupTableId(groupId: string) {
  const [row] = await db
    .select({ tableId: lineGroups.tableId })
    .from(lineGroups)
    .where(eq(lineGroups.groupId, groupId))
    .limit(1)
  return row?.tableId ?? null
}

export async function linkGroup(groupId: string, tableId: string, userId: string) {
  await db
    .insert(lineGroups)
    .values({ groupId, tableId, linkedByUserId: userId })
    .onConflictDoUpdate({
      target: lineGroups.groupId,
      set: { tableId, linkedByUserId: userId, createdAt: new Date() },
    })
}

export async function unlinkGroup(groupId: string) {
  await db.delete(lineGroups).where(eq(lineGroups.groupId, groupId))
}

/** 選んでいるテーブル。まだ選んでいなければ、参加しているいちばん新しいテーブルを選ぶ（毎回選ばせない）。 */
export async function ensureCurrentTable(userId: string) {
  const current = await currentTableId(userId)
  if (current) return current
  const [latest] = await db
    .select({ id: tables.id })
    .from(tables)
    .innerJoin(
      tableMembers,
      and(eq(tableMembers.tableId, tables.id), eq(tableMembers.userId, userId)),
    )
    .where(or(eq(tables.isArchived, false), eq(tables.ownerUserId, userId)))
    .orderBy(desc(tables.eventDate), desc(tables.createdAt))
    .limit(1)
  if (!latest) return null
  await setCurrentTable(userId, latest.id)
  return latest.id
}
