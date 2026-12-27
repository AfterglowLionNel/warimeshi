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

/** グループで「レシートを登録」を押した人が、5分以内に送った画像を1枚だけ受け取る。 */
export async function openUploadWindow(userId: string, groupId: string, minutes = 5) {
  const until = new Date(Date.now() + minutes * 60_000)
  await db
    .insert(lineUserState)
    .values({ userId, uploadGroupId: groupId, uploadUntil: until, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: lineUserState.userId,
      set: { uploadGroupId: groupId, uploadUntil: until, updatedAt: new Date() },
    })
}

/** 受け付け中なら閉じて true を返す（1枚だけ）。 */
export async function consumeUploadWindow(userId: string, groupId: string) {
  const closed = await db
    .update(lineUserState)
    .set({ uploadGroupId: null, uploadUntil: null, updatedAt: new Date() })
    .where(and(eq(lineUserState.userId, userId), eq(lineUserState.uploadGroupId, groupId)))
    .returning({ until: lineUserState.uploadUntil })
  return closed.length > 0
}
export async function uploadWindowOpen(userId: string, groupId: string) {
  const [row] = await db
    .select({ until: lineUserState.uploadUntil })
    .from(lineUserState)
    .where(and(eq(lineUserState.userId, userId), eq(lineUserState.uploadGroupId, groupId)))
    .limit(1)
  return !!row?.until && row.until > new Date()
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
