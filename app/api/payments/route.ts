import { NextResponse } from "next/server"
import { requestUserId } from "@/lib/auth/request-user"
import { db } from "@/lib/db"
import { orders, tableMembers, payments, tables } from "@/lib/db/schema"
import { eq, and, isNull } from "drizzle-orm"
import { tableEvents } from "@/lib/events/table-events"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit"
import { allocateYen, MAX_PAYMENT_AMOUNT } from "@/lib/utils/money"
import { z } from "zod"
import { settlementSnapshot } from "@/lib/utils/settlement-snapshot"

const WEIGHT_MULTIPLIERS = {
  less: 0.5,
  normal: 1,
  more: 1.5,
} as const

const FUN_ADJUSTMENT_TYPES = [
  "none",
  "remainder_roulette",
  "lucky_discount",
  "organizer_bonus",
  "full_burden_roulette",
] as const

type FunAdjustmentType = typeof FUN_ADJUSTMENT_TYPES[number]

type FunAdjustment = {
  type: FunAdjustmentType
  targetMemberId?: string
  amount?: number
}

function normalizeExemptMemberId(value: unknown, memberIds: string[]) {
  return typeof value === "string" && memberIds.includes(value) ? value : null
}

function distributeAmount(memberAmounts: Record<string, number>, memberIds: string[], amount: number) {
  if (amount <= 0 || memberIds.length === 0) return

  const base = Math.floor(amount / memberIds.length)
  let remainder = amount - base * memberIds.length

  for (const id of memberIds) {
    memberAmounts[id] = (memberAmounts[id] || 0) + base + (remainder > 0 ? 1 : 0)
    if (remainder > 0) remainder -= 1
  }
}

function applyMemberDiscount(
  memberAmounts: Record<string, number>,
  memberIds: string[],
  targetMemberId: string | undefined,
  amount: number,
) {
  if (!targetMemberId || !memberIds.includes(targetMemberId)) return

  const currentAmount = memberAmounts[targetMemberId] || 0
  const discount = Math.min(amount, Math.max(0, currentAmount))
  if (discount <= 0) return

  const recipients = memberIds.filter((id) => id !== targetMemberId)
  if (recipients.length === 0) return

  memberAmounts[targetMemberId] = currentAmount - discount
  distributeAmount(memberAmounts, recipients, discount)
}

function applyMemberExemption(
  memberAmounts: Record<string, number>,
  memberIds: string[],
  exemptMemberId: string | null,
) {
  if (!exemptMemberId || !memberIds.includes(exemptMemberId)) return

  const currentAmount = memberAmounts[exemptMemberId] || 0
  if (currentAmount <= 0) {
    memberAmounts[exemptMemberId] = 0
    return
  }

  memberAmounts[exemptMemberId] = 0
  distributeAmount(memberAmounts, memberIds.filter((id) => id !== exemptMemberId), currentAmount)
}

function applyFunAdjustment(
  memberAmounts: Record<string, number>,
  memberIds: string[],
  funAdjustment: FunAdjustment,
  exemptMemberId: string | null,
) {
  if (funAdjustment.type === "none") return
  const eligibleMemberIds = memberIds.filter((id) => id !== exemptMemberId)
  if (!funAdjustment.targetMemberId || !eligibleMemberIds.includes(funAdjustment.targetMemberId)) return

  if (funAdjustment.type === "full_burden_roulette") {
    const totalAmount = memberIds.reduce((sum, id) => sum + (memberAmounts[id] || 0), 0)
    for (const id of memberIds) {
      memberAmounts[id] = id === funAdjustment.targetMemberId ? totalAmount : 0
    }
    return
  }

  if (funAdjustment.type === "remainder_roulette") {
    const unit = 100
    let carriedAmount = 0

    for (const id of eligibleMemberIds) {
      if (id === funAdjustment.targetMemberId) continue
      const currentAmount = memberAmounts[id] || 0
      if (currentAmount <= 0) continue
      const roundedAmount = Math.floor(currentAmount / unit) * unit
      memberAmounts[id] = roundedAmount
      carriedAmount += currentAmount - roundedAmount
    }

    memberAmounts[funAdjustment.targetMemberId] = (memberAmounts[funAdjustment.targetMemberId] || 0) + carriedAmount
    return
  }

  applyMemberDiscount(memberAmounts, eligibleMemberIds, funAdjustment.targetMemberId, funAdjustment.amount || 500)
}

const resolveUserId = requestUserId;

export async function POST(request: Request) {
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail

  // 会計確定は IP あたり 1 分 30 回まで
  const limit = await rateLimit(clientKey(request, "payment-create"), { windowSec: 60, max: 30 })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "操作が早すぎます。少し待ってからお試しください。" },
      { status: 429, headers: rateLimitHeaders(limit) },
    )
  }

  const userId = await resolveUserId(request)
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const parsed = z.object({
    tableId: z.string().uuid(), payerId: z.string().uuid(),
    splitMode: z.enum(["equal", "weighted"]).default("equal"),
    memberWeights: z.record(z.string().uuid(), z.enum(["less", "normal", "more"])).default({}),
    exemptMemberId: z.string().uuid().nullable().optional(),
    funAdjustment: z.object({ type: z.enum(FUN_ADJUSTMENT_TYPES), targetMemberId: z.string().uuid().optional(), amount: z.number().int().min(1).max(10000).optional() }).default({ type: "none" }),
  }).strict().safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "分け方の入力が不正です。参加者と金額を確認してください。" }, { status: 400 })
  const body = parsed.data
  const { tableId, payerId, splitMode, memberWeights, funAdjustment } = body

  // Serialize settlement changes for this table; payment status is read under
  // the same lock so concurrent calculations never delete/recreate each other.
  const response = await db.transaction(async (tx) => {
    const db = tx
    const [lockedTable] = await db.select().from(tables).where(eq(tables.id, tableId!)).for("update")
    if (!lockedTable) return NextResponse.json({ error: "テーブルが見つかりません" }, { status: 404 })
    if (lockedTable.isArchived) {
      return NextResponse.json({ error: "アーカイブ済みのテーブルは編集できません" }, { status: 403 })
    }

    // Verify membership
    const [member] = await db
      .select({ id: tableMembers.id })
      .from(tableMembers)
      .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
      .limit(1)

    if (!member) {
      return NextResponse.json({ error: "Not a member" }, { status: 403 })
    }

    // Get all members
    const members = await db
      .select({ id: tableMembers.id, displayName: tableMembers.displayName })
      .from(tableMembers)
      .where(eq(tableMembers.tableId, tableId))
      .orderBy(tableMembers.joinedAt, tableMembers.id)

    if (members.length < 2) {
      return NextResponse.json({ error: "割り勘には2人以上のメンバーが必要です" }, { status: 400 })
    }

    // Get all active orders
    const allOrders = await db
      .select({ id: orders.id, memberId: orders.memberId, lineTotal: orders.lineTotal, updatedAt: orders.updatedAt })
      .from(orders)
      .where(and(eq(orders.tableId, tableId), isNull(orders.deletedAt)))

    const totalAmount = allOrders.reduce((s, o) => s + o.lineTotal, 0)
    if (!Number.isSafeInteger(totalAmount) || totalAmount > MAX_PAYMENT_AMOUNT || totalAmount < 0) {
      return NextResponse.json({ error: "会計の合計額が対応範囲を超えています" }, { status: 400 })
    }
    if (totalAmount === 0) {
      return NextResponse.json({ error: "注文がありません" }, { status: 400 })
    }

    // Verify payer is a member
    const payer = members.find((m) => m.id === payerId)
    if (!payer) {
      return NextResponse.json({ error: "会計者がメンバーに存在しません" }, { status: 400 })
    }

    const memberIds = members.map((m) => m.id)
    if (Object.keys(memberWeights).some(id => !memberIds.includes(id)) || (body.exemptMemberId && !memberIds.includes(body.exemptMemberId)) || (funAdjustment.type !== "none" && (!funAdjustment.targetMemberId || !memberIds.includes(funAdjustment.targetMemberId) || funAdjustment.targetMemberId === body.exemptMemberId))) {
      return NextResponse.json({ error: "分け方の対象者を選び直してください" }, { status: 400 })
    }
    const exemptMemberId = normalizeExemptMemberId(body?.exemptMemberId, memberIds)
    const effectiveFunAdjustment =
      funAdjustment.targetMemberId && funAdjustment.targetMemberId === exemptMemberId ? { type: "none" as const } : funAdjustment

    const settings = { payerId, splitMode, memberWeights, exemptMemberId, funAdjustment: effectiveFunAdjustment, totalAmount, snapshot: settlementSnapshot(members, allOrders), memberAmounts: {} as Record<string, number> }

    const otherMembers = members.filter((m) => m.id !== payerId)

    // Calculate amounts per member
    const memberAmounts: Record<string, number> = {}

    if (splitMode === "weighted") {
      // UIの表記どおり、多め=1.5 / 普通=1.0 / 少なめ=0.5 の比率で配分する。
      const totalWeight = members.reduce((sum, member) => {
        const key = (memberWeights[member.id] || "normal") as keyof typeof WEIGHT_MULTIPLIERS
        return sum + (WEIGHT_MULTIPLIERS[key] ?? WEIGHT_MULTIPLIERS.normal)
      }, 0)

      const weightedMembers = members.map((m, index) => {
        const weightKey = (memberWeights[m.id] || "normal") as keyof typeof WEIGHT_MULTIPLIERS
        const multiplier = WEIGHT_MULTIPLIERS[weightKey] ?? WEIGHT_MULTIPLIERS.normal
        return {
          id: m.id,
          index,
          rawAmount: (totalAmount * multiplier) / totalWeight,
        }
      })

      let assignedTotal = 0
      for (const memberShare of weightedMembers) {
        const amount = Math.floor(memberShare.rawAmount)
        memberAmounts[memberShare.id] = amount
        assignedTotal += amount
      }

      let remainder = totalAmount - assignedTotal
      const remainderOrder = [...weightedMembers].sort((a, b) => {
        const fractionDiff = (b.rawAmount - Math.floor(b.rawAmount)) - (a.rawAmount - Math.floor(a.rawAmount))
        return fractionDiff || a.index - b.index
      })

      for (const memberShare of remainderOrder) {
        if (remainder <= 0) break
        memberAmounts[memberShare.id] += 1
        remainder -= 1
      }
    } else {
      const amounts = allocateYen(totalAmount, members.map(() => 1))
      members.forEach((m, index) => { memberAmounts[m.id] = amounts[index] })
    }

    applyMemberExemption(memberAmounts, memberIds, exemptMemberId)
    applyFunAdjustment(memberAmounts, memberIds, effectiveFunAdjustment, exemptMemberId)

    if (Object.values(memberAmounts).some(amount => !Number.isSafeInteger(amount) || amount < 0) || Object.values(memberAmounts).reduce((sum, amount) => sum + amount, 0) !== totalAmount) {
      return NextResponse.json({ error: "配分の合計を確認できませんでした。保存はしていません。" }, { status: 409 })
    }
    settings.memberAmounts = memberAmounts

    const paymentValues = otherMembers
      .filter((m) => (memberAmounts[m.id] || 0) > 0)
      .map((m) => ({
        tableId,
        fromMemberId: m.id,
        toMemberId: payerId,
        amount: memberAmounts[m.id],
        splitMode,
      }))

    const existing = await db.select().from(payments).where(eq(payments.tableId, tableId)).for("update")
    const byMember = new Map(existing.map(p => [p.fromMemberId, p]))
    const nextByMember = new Map(paymentValues.map(p => [p.fromMemberId, p]))
    if (existing.some(p => p.isPaid && (
      nextByMember.get(p.fromMemberId)?.amount !== p.amount ||
      nextByMember.get(p.fromMemberId)?.toMemberId !== p.toMemberId
    ))) {
      return NextResponse.json({ error: "支払い済みの金額や立替者が変わります。変更内容を確認し、該当する支払いを未払いに戻してから会計を更新してください。" }, { status: 409 })
    }
    // Preserve record IDs and paid timestamps for unchanged obligations.
    for (const old of existing) {
      if (!nextByMember.has(old.fromMemberId)) await db.delete(payments).where(eq(payments.id, old.id))
    }
    const inserted: (typeof payments.$inferSelect)[] = []
    for (const value of paymentValues) {
      const old = byMember.get(value.fromMemberId)
      const [saved] = old
        ? await db.update(payments).set(value).where(eq(payments.id, old.id)).returning()
        : await db.insert(payments).values(value).returning()
      inserted.push(saved)
    }
    await db.update(tables).set({ settlementSettings: settings }).where(eq(tables.id, tableId))

    return NextResponse.json({
      data: inserted,
      memberAmounts,
      totalAmount,
      memberCount: members.length,
      payerId,
      payerName: payer.displayName,
      splitMode,
      settings,
    })
  })
  if (response.ok) tableEvents.emitTableEvent(tableId!, "payment:updated", {})
  return response
}

export async function GET(request: Request) {
  const userId = await resolveUserId(request)
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const tableId = searchParams.get("tableId")

  if (!tableId || !z.string().uuid().safeParse(tableId).success) {
    return NextResponse.json({ error: "tableId is required" }, { status: 400 })
  }

  // Verify membership
  const [member] = await db
    .select({ id: tableMembers.id })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
    .limit(1)

  if (!member) {
    return NextResponse.json({ error: "Not a member" }, { status: 403 })
  }

  // Get table settings
  const [tableRow] = await db
    .select({ settlementSettings: tables.settlementSettings, isArchived: tables.isArchived, ownerUserId: tables.ownerUserId })
    .from(tables)
    .where(eq(tables.id, tableId))
    .limit(1)

  if (tableRow?.isArchived && tableRow.ownerUserId !== userId) {
    return NextResponse.json({ error: "このテーブルはアーカイブされています" }, { status: 403 })
  }

  const settings = (tableRow?.settlementSettings as {
    payerId?: string
    splitMode?: string
    memberWeights?: Record<string, string>
    exemptMemberId?: string | null
    funAdjustment?: FunAdjustment
    totalAmount?: number
    snapshot?: string
    memberAmounts?: Record<string, number>
  }) || {}

  const paymentsData = await db
    .select({
      id: payments.id,
      tableId: payments.tableId,
      fromMemberId: payments.fromMemberId,
      toMemberId: payments.toMemberId,
      amount: payments.amount,
      isPaid: payments.isPaid,
      paidAt: payments.paidAt,
      splitMode: payments.splitMode,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .where(eq(payments.tableId, tableId))

  // Get member names
  const memberNames = await db
    .select({ id: tableMembers.id, displayName: tableMembers.displayName })
    .from(tableMembers)
    .where(eq(tableMembers.tableId, tableId))

  const nameMap = Object.fromEntries(memberNames.map((m) => [m.id, m.displayName]))

  // Get order totals
  const allOrders = await db
    .select({ id: orders.id, memberId: orders.memberId, lineTotal: orders.lineTotal, updatedAt: orders.updatedAt })
    .from(orders)
    .where(and(eq(orders.tableId, tableId), isNull(orders.deletedAt)))

  const currentOrderTotal = allOrders.reduce((s, o) => s + o.lineTotal, 0)
  const totalAmount = settings.totalAmount ?? currentOrderTotal

  // Determine payer
  const payerMemberId = paymentsData.length > 0 ? paymentsData[0].toMemberId : (settings.payerId || null)
  const payerName = payerMemberId ? (nameMap[payerMemberId] ?? "不明") : null

  // Determine split mode
  const recordSplitMode = paymentsData.length > 0
    ? paymentsData[0].splitMode || "equal"
    : (settings.splitMode || "equal")

  // Reconstruct memberAmounts from payment records
  const memberAmounts: Record<string, number> = { ...settings.memberAmounts }
  for (const p of paymentsData) {
    memberAmounts[p.fromMemberId] = p.amount
  }
  if (payerMemberId) {
    const othersTotal = paymentsData.reduce((s, p) => s + p.amount, 0)
    memberAmounts[payerMemberId] = settings.memberAmounts?.[payerMemberId] ?? Math.max(0, totalAmount - othersTotal)
  }

  const enriched = paymentsData.map((p) => ({
    ...p,
    fromName: nameMap[p.fromMemberId] ?? "不明",
    toName: nameMap[p.toMemberId] ?? "不明",
  }))

  return NextResponse.json({
    data: enriched,
    needsRecalculation: !!payerMemberId && settings.snapshot !== settlementSnapshot(memberNames, allOrders),
    memberAmounts,
    totalAmount,
    memberCount: memberNames.length,
    payerId: payerMemberId,
    payerName,
    splitMode: recordSplitMode,
    settings,
  })
}
