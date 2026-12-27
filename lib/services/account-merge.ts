import "server-only"
import { and, eq, inArray } from "drizzle-orm"
import { db } from "@/lib/db"
import {
  accounts,
  lineGroups,
  lineImages,
  lineUserState,
  mcpAuditLog,
  menuReadings,
  menuRequests,
  oauthAuthRequests,
  oauthGrants,
  orderRequests,
  orders,
  payments,
  tableMembers,
  tables,
  taxiRecords,
  taxiSegments,
  users,
} from "@/lib/db/schema"
import { tableEvents } from "@/lib/events/table-events"
import { moveMemberOrders } from "@/lib/services/orders"

// 2つの会員を1つにまとめる。from の会計・注文・連携・ログインの手段（accounts）をすべて to に移し、from を消す。
// 例: LINE でログインしてできた会員を、普段使っている Google の会員にまとめる（LINE の公式アカウントの「つなぐ」から）。
// 同じ会計に両方が参加していて、支払い済みかアーカイブの記録があるときは、何も変えずに止める（ゲストの引き継ぎと同じ）。

export class MergeConflictError extends Error {
  constructor(public reason: "settled_conflict" | "same_user") {
    super(reason)
  }
}

export type MergeSummary = { tableCount: number; ownedCount: number }

/** まとめる前に見せる、from の会員にある会計の数。 */
export async function mergeSummary(fromId: string): Promise<MergeSummary> {
  const memberships = await db
    .select({ tableId: tableMembers.tableId })
    .from(tableMembers)
    .where(eq(tableMembers.userId, fromId))
  const owned = await db
    .select({ id: tables.id })
    .from(tables)
    .where(eq(tables.ownerUserId, fromId))
  return { tableCount: new Set(memberships.map(m => m.tableId)).size, ownedCount: owned.length }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** トランザクションの中で from を to にまとめる。呼び出し側が同じトランザクションで accounts などを確かめられるようにする。 */
export async function mergeUserInto(tx: Tx, fromId: string, toId: string) {
  if (fromId === toId) throw new MergeConflictError("same_user")
  await tx
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.id, [fromId, toId]))
    .orderBy(users.id)
    .for("update")
  const memberships = await tx.select().from(tableMembers).where(eq(tableMembers.userId, fromId))
  const owned = await tx
    .select({ id: tables.id })
    .from(tables)
    .where(eq(tables.ownerUserId, fromId))
  const references = await Promise.all([
    tx
      .select({ tableId: tableMembers.tableId })
      .from(tableMembers)
      .where(eq(tableMembers.addedByUserId, fromId)),
    tx.select({ tableId: orders.tableId }).from(orders).where(eq(orders.createdByUserId, fromId)),
    tx
      .select({ tableId: taxiRecords.tableId })
      .from(taxiRecords)
      .where(eq(taxiRecords.createdByUserId, fromId)),
    tx
      .select({ tableId: orderRequests.tableId })
      .from(orderRequests)
      .where(eq(orderRequests.createdByUserId, fromId)),
  ])
  const tableIds = [
    ...new Set([
      ...memberships.map(m => m.tableId),
      ...owned.map(t => t.id),
      ...references.flat().map(r => r.tableId),
    ]),
  ].sort()
  const lockedTables = tableIds.length
    ? await tx
        .select()
        .from(tables)
        .where(inArray(tables.id, tableIds))
        .orderBy(tables.id)
        .for("update")
    : []

  const collisions = []
  for (const membership of memberships) {
    const [existing] = await tx
      .select()
      .from(tableMembers)
      .where(and(eq(tableMembers.tableId, membership.tableId), eq(tableMembers.userId, toId)))
    if (!existing) continue
    const [paid] = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.tableId, membership.tableId), eq(payments.isPaid, true)))
      .limit(1)
    if (paid || lockedTables.find(t => t.id === membership.tableId)?.isArchived)
      throw new MergeConflictError("settled_conflict")
    collisions.push({ from: membership, existing })
  }
  for (const pair of collisions) {
    await moveMemberOrders(tx, pair.from.id, pair.existing.id)
    await tx
      .update(taxiSegments)
      .set({ memberId: pair.existing.id })
      .where(eq(taxiSegments.memberId, pair.from.id))
    // 精算をやり直してもらう。支払い済みの記録が無いことは上で確かめた。
    await tx.delete(payments).where(eq(payments.tableId, pair.from.tableId))
    await tx
      .update(tables)
      .set({ settlementSettings: null })
      .where(eq(tables.id, pair.from.tableId))
    await tx
      .update(tableMembers)
      .set({ isMaster: pair.existing.isMaster || pair.from.isMaster, isGuest: false })
      .where(eq(tableMembers.id, pair.existing.id))
    await tx.delete(tableMembers).where(eq(tableMembers.id, pair.from.id))
  }

  await tx
    .update(tables)
    .set({ ownerUserId: toId, updatedAt: new Date() })
    .where(eq(tables.ownerUserId, fromId))
  await tx
    .update(tableMembers)
    .set({ userId: toId, isGuest: false })
    .where(eq(tableMembers.userId, fromId))
  await tx
    .update(tableMembers)
    .set({ addedByUserId: toId })
    .where(eq(tableMembers.addedByUserId, fromId))
  await tx.update(orders).set({ createdByUserId: toId }).where(eq(orders.createdByUserId, fromId))
  await tx
    .update(taxiRecords)
    .set({ createdByUserId: toId })
    .where(eq(taxiRecords.createdByUserId, fromId))
  await tx
    .update(orderRequests)
    .set({ createdByUserId: toId })
    .where(eq(orderRequests.createdByUserId, fromId))
  await tx.update(menuRequests).set({ userId: toId }).where(eq(menuRequests.userId, fromId))
  await tx.update(menuReadings).set({ userId: toId }).where(eq(menuReadings.userId, fromId))
  await tx.update(oauthGrants).set({ userId: toId }).where(eq(oauthGrants.userId, fromId))
  await tx
    .update(oauthAuthRequests)
    .set({ userId: toId })
    .where(eq(oauthAuthRequests.userId, fromId))
  await tx.update(mcpAuditLog).set({ userId: toId }).where(eq(mcpAuditLog.userId, fromId))
  await tx.update(lineImages).set({ userId: toId }).where(eq(lineImages.userId, fromId))
  await tx
    .update(lineGroups)
    .set({ linkedByUserId: toId })
    .where(eq(lineGroups.linkedByUserId, fromId))
  const [toState] = await tx
    .select({ id: lineUserState.userId })
    .from(lineUserState)
    .where(eq(lineUserState.userId, toId))
  if (toState) await tx.delete(lineUserState).where(eq(lineUserState.userId, fromId))
  else await tx.update(lineUserState).set({ userId: toId }).where(eq(lineUserState.userId, fromId))
  await tx.update(accounts).set({ userId: toId }).where(eq(accounts.userId, fromId))
  await tx.delete(users).where(eq(users.id, fromId))
  return { tableIds, recalculationRequired: collisions.map(c => c.from.tableId) }
}

/** 変わった会計の画面に、参加者が変わったことを知らせる。トランザクションのあとに呼ぶ。 */
export function announceMerged(tableIds: string[]) {
  for (const tableId of tableIds) tableEvents.emitTableEvent(tableId, "member:joined", {})
}
