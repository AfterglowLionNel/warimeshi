import { readJson } from "@/lib/security/read-json"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import {
  users,
  tables,
  tableMembers,
  orders,
  orderRequests,
  payments,
  taxiRecords,
  taxiSegments,
} from "@/lib/db/schema"
import { eq, and, inArray } from "drizzle-orm"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit"
import { moveMemberOrders } from "@/lib/services/orders"

import { tableEvents } from "@/lib/events/table-events"

const GUEST_COOKIE_NAME = "wm_guest_token"

// guestToken は randomUUID 由来の UUID v4。形式を絞ることで雑な brute force を弾く。
const postSchema = z.object({
  guestToken: z.string().uuid(),
})

export async function POST(request: Request) {
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail

  // ゲスト紐付けは IP あたり 1 時間 10 回まで (ブルートフォース防止)
  const limit = await rateLimit(clientKey(request, "link-guest"), { windowSec: 3600, max: 10 })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "試行回数が上限に達しました。しばらく経ってからお試しください。" },
      { status: 429, headers: rateLimitHeaders(limit) },
    )
  }

  const session = await auth()

  if (!session?.user?.id) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  }

  const body = await readJson(request)
  const parsed = postSchema.safeParse(body)

  if (!parsed.success) {
    return NextResponse.json(
      { error: "操作を受け付けられませんでした。ページを開き直してください。" },
      { status: 400 },
    )
  }

  const guestToken = parsed.data.guestToken

  // 所有権検証: HttpOnly Cookie に保存された guestToken と body の guestToken が一致することを要求。
  // これにより、他人の guestToken を入手しただけでは link-guest 経由でデータを乗っ取れない。
  const cookieStore = await cookies()
  const cookieToken = cookieStore.get(GUEST_COOKIE_NAME)?.value
  if (!cookieToken || cookieToken !== guestToken) {
    return NextResponse.json(
      {
        error:
          "ゲストトークンの所有者として確認できませんでした。ゲストとして利用していたデバイスからログインしてリンクしてください。",
      },
      { status: 403 },
    )
  }

  // Find the authenticated user in DB
  const [authenticatedUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1)

  if (!authenticatedUser) {
    return NextResponse.json(
      { error: "アカウントを確認できません。再ログインしてください" },
      { status: 400 },
    )
  }

  // Find the guest user by token
  const [guestUser] = await db
    .select({
      id: users.id,
      isGuestUser: users.isGuestUser,
      guestTokenExpiresAt: users.guestTokenExpiresAt,
    })
    .from(users)
    .where(eq(users.guestToken, guestToken))
    .limit(1)

  if (!guestUser) {
    return NextResponse.json({ error: "ゲストの記録が見つかりません" }, { status: 404 })
  }

  if (!guestUser.isGuestUser) {
    return NextResponse.json({ error: "ゲストの記録ではないため、引き継げません" }, { status: 400 })
  }

  if (guestUser.guestTokenExpiresAt && new Date(guestUser.guestTokenExpiresAt) < new Date()) {
    return NextResponse.json({ error: "ゲスト情報の有効期限が切れています" }, { status: 401 })
  }

  // If it's the same user, just clear the guest status
  if (guestUser.id === authenticatedUser.id) {
    await db
      .update(users)
      .set({
        isGuestUser: false,
        guestToken: null,
        guestTokenExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, guestUser.id))

    const sameUserResponse = NextResponse.json({
      success: true,
      message: "ゲストの記録を引き継ぎました",
      migratedTables: 0,
      migratedMemberships: 0,
      migratedOrders: 0,
    })
    sameUserResponse.cookies.delete(GUEST_COOKIE_NAME)
    return sameUserResponse
  }

  try {
    const result = await db.transaction(async tx => {
      // Revalidate after locking: a concurrent link must not migrate twice.
      const lockedUsers = await tx
        .select()
        .from(users)
        .where(inArray(users.id, [guestUser.id, authenticatedUser.id]))
        .orderBy(users.id)
        .for("update")
      const guest = lockedUsers.find(user => user.id === guestUser.id)
      if (
        !guest?.isGuestUser ||
        guest.guestToken !== guestToken ||
        (guest.guestTokenExpiresAt && guest.guestTokenExpiresAt <= new Date())
      )
        throw new Error("LINK_ALREADY_CHANGED")
      const memberships = await tx
        .select()
        .from(tableMembers)
        .where(eq(tableMembers.userId, guest.id))
      const owned = await tx
        .select({ id: tables.id })
        .from(tables)
        .where(eq(tables.ownerUserId, guest.id))
      const references = await Promise.all([
        tx
          .select({ tableId: tableMembers.tableId })
          .from(tableMembers)
          .where(eq(tableMembers.addedByUserId, guest.id)),
        tx
          .select({ tableId: orders.tableId })
          .from(orders)
          .where(eq(orders.createdByUserId, guest.id)),
        tx
          .select({ tableId: taxiRecords.tableId })
          .from(taxiRecords)
          .where(eq(taxiRecords.createdByUserId, guest.id)),
        tx
          .select({ tableId: orderRequests.tableId })
          .from(orderRequests)
          .where(eq(orderRequests.createdByUserId, guest.id)),
      ])
      const tableIds = [
        ...new Set([
          ...memberships.map(m => m.tableId),
          ...owned.map(t => t.id),
          ...references.flat().map(row => row.tableId),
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
          .where(
            and(
              eq(tableMembers.tableId, membership.tableId),
              eq(tableMembers.userId, authenticatedUser.id),
            ),
          )
        if (existing) {
          const [paid] = await tx
            .select({ id: payments.id })
            .from(payments)
            .where(and(eq(payments.tableId, membership.tableId), eq(payments.isPaid, true)))
            .limit(1)
          // A partial paid balance cannot be represented by the boolean schema.
          // Reject the entire migration before changing any rows.
          if (paid || lockedTables.find(t => t.id === membership.tableId)?.isArchived)
            throw new Error("LINK_SETTLED_CONFLICT")
          collisions.push({ guest: membership, existing })
        }
      }
      for (const pair of collisions) {
        await moveMemberOrders(tx, pair.guest.id, pair.existing.id)
        await tx
          .update(taxiSegments)
          .set({ memberId: pair.existing.id })
          .where(eq(taxiSegments.memberId, pair.guest.id))
        await tx.delete(payments).where(eq(payments.tableId, pair.guest.tableId))
        await tx
          .update(tables)
          .set({ settlementSettings: null })
          .where(eq(tables.id, pair.guest.tableId))
        await tx
          .update(tableMembers)
          .set({ isMaster: pair.existing.isMaster || pair.guest.isMaster, isGuest: false })
          .where(eq(tableMembers.id, pair.existing.id))
        await tx.delete(tableMembers).where(eq(tableMembers.id, pair.guest.id))
      }
      const updatedTables = await tx
        .update(tables)
        .set({ ownerUserId: authenticatedUser.id, updatedAt: new Date() })
        .where(eq(tables.ownerUserId, guest.id))
        .returning({ id: tables.id })
      await tx
        .update(tableMembers)
        .set({ userId: authenticatedUser.id, isGuest: false })
        .where(eq(tableMembers.userId, guest.id))
      await tx
        .update(tableMembers)
        .set({ addedByUserId: authenticatedUser.id })
        .where(eq(tableMembers.addedByUserId, guest.id))
      const updatedOrders = await tx
        .update(orders)
        .set({ createdByUserId: authenticatedUser.id })
        .where(eq(orders.createdByUserId, guest.id))
        .returning({ id: orders.id })
      await tx
        .update(taxiRecords)
        .set({ createdByUserId: authenticatedUser.id })
        .where(eq(taxiRecords.createdByUserId, guest.id))
      await tx
        .update(orderRequests)
        .set({ createdByUserId: authenticatedUser.id })
        .where(eq(orderRequests.createdByUserId, guest.id))
      await tx.delete(users).where(eq(users.id, guest.id))
      return {
        migratedTables: updatedTables.length,
        migratedMemberships: memberships.length,
        migratedOrders: updatedOrders.length,
        recalculationRequired: collisions.map(pair => pair.guest.tableId),
        tableIds,
      }
    })
    for (const tableId of result.tableIds) tableEvents.emitTableEvent(tableId, "member:joined", {})
    const response = NextResponse.json({
      success: true,
      migratedTables: result.migratedTables,
      migratedMemberships: result.migratedMemberships,
      migratedOrders: result.migratedOrders,
      recalculationRequired: result.recalculationRequired,
    })
    response.cookies.delete(GUEST_COOKIE_NAME)
    return response
  } catch (error) {
    if (error instanceof Error && error.message === "LINK_SETTLED_CONFLICT")
      return NextResponse.json(
        {
          error:
            "同じ会計に両方のアカウントが参加しており、支払い済みまたはアーカイブの記録があります。データは変更していません。幹事と会計の訂正を確認してから再試行してください。",
        },
        { status: 409 },
      )
    if (error instanceof Error && error.message === "LINK_ALREADY_CHANGED")
      return NextResponse.json(
        { error: "ゲストの状態が変更されています。再読み込みしてください。" },
        { status: 409 },
      )
    console.error("Guest account migration failed")
    return NextResponse.json(
      { error: "ゲストの記録を引き継げませんでした。もう一度お試しください。" },
      { status: 500 },
    )
  }
}
