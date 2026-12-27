import "server-only"
import { createHash } from "node:crypto"
import { NextResponse } from "next/server"
import { z } from "zod"
import { eq, and, isNull } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders, tableMembers, payments, tables } from "@/lib/db/schema"
import { tableRead, type TableReader } from "@/lib/db/table-read"
import { tableWrite } from "@/lib/db/table-write"
import { MAX_PAYMENT_AMOUNT } from "@/lib/utils/money"
import {
  WEIGHT_MULTIPLIERS,
  FUN_ADJUSTMENT_TYPES,
  applyMemberExemption,
  applyFunAdjustment,
  type FunAdjustment,
} from "@/lib/utils/bill-adjustments"
import { calculateBill, splitBill, type Bill } from "@/lib/utils/billing"
import { matchesSettlementSnapshot, settlementSnapshot } from "@/lib/utils/settlement-snapshot"
import { byMemberOrder, netTransfers } from "@/lib/utils/settlement-transfers"
import { canManageMember } from "@/lib/auth/table-policy"

// Web の精算 API と MCP の精算ツールが同じ計算と保存を使うための処理。
// 戻り値は route handler と同じ NextResponse。MCP 側は JSON と status を読む。

export const settleBodySchema = z
  .object({
    tableId: z.string().uuid(),
    payerId: z.string().uuid(),
    splitMode: z.enum(["equal", "weighted"]).default("equal"),
    memberWeights: z.record(z.string().uuid(), z.enum(["less", "normal", "more"])).default({}),
    exemptMemberId: z.string().uuid().nullable().optional(),
    funAdjustment: z
      .object({
        type: z.enum(FUN_ADJUSTMENT_TYPES),
        targetMemberId: z.string().uuid().optional(),
        amount: z.number().int().min(1).max(10000).optional(),
      })
      .default({ type: "none" }),
    // 店に払った人が複数いるときの、それぞれが払った額。合計は会計の総額と一致させる。
    // 省いたときは、payerId の1人が全額を払ったものとして扱う。
    payers: z
      .array(
        z
          .object({
            memberId: z.string().uuid(),
            amount: z.number().int().min(0).max(MAX_PAYMENT_AMOUNT),
          })
          .strict(),
      )
      .min(1)
      .max(100)
      .optional(),
  })
  .strict()

export type SettlementPayer = { memberId: string; amount: number }

export type SettleBody = z.infer<typeof settleBodySchema>

function normalizeExemptMemberId(value: unknown, memberIds: string[]) {
  return typeof value === "string" && memberIds.includes(value) ? value : null
}

export type SettleOptions = {
  // true なら保存せず、保存したときと同じ計算結果と支払済みとの食い違いだけを返す。
  dryRun?: boolean
  // 幹事だけに確定を許す（Web と MCP の両方で使う）。幹事のアカウントが消えた会計は、参加者が確定できる。
  ownerOnly?: boolean
  // MCP の確認コード用。計算時点の会計の状態が一致するときだけ保存する。
  expectedSnapshot?: string
  // 別端末から割り方を更新したとき、先に開いていた画面で上書きしない。
  expectedRevision?: string
}

function settlementRevision(settings: unknown) {
  return createHash("sha256")
    .update(JSON.stringify(settings ?? null))
    .digest("hex")
}

export async function settleTable(userId: string, body: SettleBody, options: SettleOptions = {}) {
  const { tableId, payerId, splitMode, memberWeights, funAdjustment } = body

  // Serialize settlement changes for this table; payment status is read under
  // the same lock so concurrent calculations never delete/recreate each other.
  return tableWrite(
    tableId,
    "payment:updated",
    async tx => {
      const db = tx
      const [lockedTable] = await db
        .select()
        .from(tables)
        .where(eq(tables.id, tableId!))
        .for("update")
      if (!lockedTable)
        return NextResponse.json({ error: "テーブルが見つかりません" }, { status: 404 })
      if (lockedTable.isArchived) {
        return NextResponse.json(
          { error: "アーカイブ済みのテーブルは編集できません" },
          { status: 403 },
        )
      }

      // Verify membership
      const [member] = await db
        .select({ id: tableMembers.id })
        .from(tableMembers)
        .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
        .limit(1)

      if (!member) {
        return NextResponse.json({ error: "このテーブルに参加していません" }, { status: 403 })
      }
      if (options.ownerOnly && lockedTable.ownerUserId && lockedTable.ownerUserId !== userId) {
        return NextResponse.json(
          { error: "精算の確定は幹事だけができます", code: "owner_only" },
          { status: 403 },
        )
      }

      if (
        options.expectedRevision &&
        options.expectedRevision !== settlementRevision(lockedTable.settlementSettings)
      ) {
        return NextResponse.json(
          {
            error: "別の画面で割り方が更新されました。最新の会計を確認してください。",
            code: "stale_settings",
          },
          { status: 409 },
        )
      }

      // Get all members
      const members = await db
        .select({ id: tableMembers.id, displayName: tableMembers.displayName })
        .from(tableMembers)
        .where(eq(tableMembers.tableId, tableId))
        .orderBy(tableMembers.joinedAt, tableMembers.id)

      if (members.length < 2) {
        return NextResponse.json({ error: "割り勘には2人以上の参加者が必要です" }, { status: 400 })
      }

      // Get all active orders
      const allOrders = await db
        .select({
          id: orders.id,
          memberId: orders.memberId,
          lineTotal: orders.lineTotal,
          updatedAt: orders.updatedAt,
        })
        .from(orders)
        .where(and(eq(orders.tableId, tableId), isNull(orders.deletedAt)))

      let bill: Bill
      try {
        bill = calculateBill(
          allOrders.reduce((s, o) => s + o.lineTotal, 0),
          lockedTable.billingSettings,
          members.length,
        )
      } catch {
        return NextResponse.json({ error: "会計の合計額が対応範囲を超えています" }, { status: 400 })
      }
      const totalAmount = bill.totalAmount
      if (
        !Number.isSafeInteger(totalAmount) ||
        totalAmount > MAX_PAYMENT_AMOUNT ||
        totalAmount < 0
      ) {
        return NextResponse.json({ error: "会計の合計額が対応範囲を超えています" }, { status: 400 })
      }
      if (allOrders.length === 0 && bill.coverSubtotal === 0 && bill.chargeSubtotal === 0) {
        return NextResponse.json({ error: "注文がありません" }, { status: 400 })
      }

      // 払った人（複数のこともある）。額の大きい順に並べ、いちばん多く払った人を payerId として残す。
      // 0円の人は除く。全員が0円の会計（無料の注文だけのとき）では、payerId がいなくならないように残す。
      const paidBy: SettlementPayer[] = (
        body.payers?.length ? body.payers : [{ memberId: payerId, amount: totalAmount }]
      ).filter((p, _, all) => p.amount > 0 || all.every(other => other.amount === 0))
      if (
        new Set(paidBy.map(p => p.memberId)).size !== paidBy.length ||
        paidBy.some(p => !members.some(m => m.id === p.memberId))
      ) {
        return NextResponse.json({ error: "立て替えた人を選び直してください" }, { status: 400 })
      }
      if (paidBy.reduce((sum, p) => sum + p.amount, 0) !== totalAmount) {
        return NextResponse.json(
          {
            error: `払った額の合計が、会計の合計（${totalAmount.toLocaleString("ja-JP")}円）と一致しません。`,
            code: "payers_total_mismatch",
          },
          { status: 400 },
        )
      }
      const payers = [...paidBy].sort(
        (a, b) =>
          b.amount - a.amount ||
          members.findIndex(m => m.id === a.memberId) - members.findIndex(m => m.id === b.memberId),
      )
      const mainPayerId = payers[0].memberId
      const payer = members.find(m => m.id === mainPayerId)!

      const memberIds = members.map(m => m.id)
      if (
        Object.keys(memberWeights).some(id => !memberIds.includes(id)) ||
        (body.exemptMemberId && !memberIds.includes(body.exemptMemberId)) ||
        (funAdjustment.type !== "none" &&
          (!funAdjustment.targetMemberId ||
            !memberIds.includes(funAdjustment.targetMemberId) ||
            funAdjustment.targetMemberId === body.exemptMemberId))
      ) {
        return NextResponse.json({ error: "分け方の対象者を選び直してください" }, { status: 400 })
      }
      const exemptMemberId = normalizeExemptMemberId(body?.exemptMemberId, memberIds)
      const effectiveFunAdjustment =
        funAdjustment.targetMemberId && funAdjustment.targetMemberId === exemptMemberId
          ? { type: "none" as const }
          : funAdjustment

      const snapshot = settlementSnapshot(members, allOrders, lockedTable.billingSettings)
      if (options.expectedSnapshot !== undefined && options.expectedSnapshot !== snapshot) {
        return NextResponse.json(
          {
            error:
              "注文・参加者・税の設定がプレビューのあとに変わりました。もう一度プレビューしてください。",
            code: "stale_preview",
          },
          { status: 409 },
        )
      }
      const settings = {
        payerId: mainPayerId,
        payers,
        splitMode,
        memberWeights,
        exemptMemberId,
        funAdjustment: effectiveFunAdjustment,
        totalAmount,
        snapshot,
        bill,
        memberAmounts: {} as Record<string, number>,
      }

      // Calculate amounts per member
      const memberAmounts: Record<string, number> = {}

      const amounts = splitBill(
        bill,
        members.map(
          member =>
            WEIGHT_MULTIPLIERS[
              (memberWeights[member.id] || "normal") as keyof typeof WEIGHT_MULTIPLIERS
            ],
        ),
        splitMode,
      )
      members.forEach((member, index) => {
        memberAmounts[member.id] = amounts[index]
      })

      applyMemberExemption(memberAmounts, memberIds, exemptMemberId)
      applyFunAdjustment(memberAmounts, memberIds, effectiveFunAdjustment, exemptMemberId)

      if (
        Object.values(memberAmounts).some(amount => !Number.isSafeInteger(amount) || amount < 0) ||
        Object.values(memberAmounts).reduce((sum, amount) => sum + amount, 0) !== totalAmount
      ) {
        return NextResponse.json(
          { error: "配分の合計を確認できませんでした。保存はしていません。" },
          { status: 409 },
        )
      }
      settings.memberAmounts = memberAmounts

      // 各自の差額（負担額 − 払った額）から送金を決める。払った人が1人なら、全員がその人へ自分の負担額を送る。
      const transfers = netTransfers(
        memberIds,
        memberAmounts,
        Object.fromEntries(payers.map(p => [p.memberId, p.amount])),
      )
      const paymentValues = transfers
        .map(t => ({
          tableId,
          fromMemberId: t.from,
          toMemberId: t.to,
          amount: t.amount,
          splitMode,
        }))
        .sort(byMemberOrder(members))

      // 払う人と受け取る人の組ごとに1行。
      const pairKey = (p: { fromMemberId: string; toMemberId: string }) =>
        `${p.fromMemberId}|${p.toMemberId}`
      const existing = await db
        .select()
        .from(payments)
        .where(eq(payments.tableId, tableId))
        .for("update")
      if (new Set(existing.map(pairKey)).size !== existing.length)
        return NextResponse.json(
          {
            error:
              "支払いの記録が重複しているため、会計を確定できません。お問い合わせからご連絡ください。",
          },
          { status: 409 },
        )
      const byPair = new Map(existing.map(p => [pairKey(p), p]))
      const nextByPair = new Map(paymentValues.map(p => [pairKey(p), p]))
      const paidConflicts = existing.filter(
        p => p.isPaid && nextByPair.get(pairKey(p))?.amount !== p.amount,
      )
      if (options.dryRun) {
        return NextResponse.json({
          preview: true,
          memberAmounts,
          totalAmount,
          bill,
          memberCount: members.length,
          payerId: mainPayerId,
          payerName: payer.displayName,
          payers,
          splitMode,
          transfers: paymentValues.map(p => ({
            from: p.fromMemberId,
            to: p.toMemberId,
            amount: p.amount,
          })),
          exemptMemberId,
          snapshot,
          members: members.map(m => ({ id: m.id, displayName: m.displayName })),
          paidConflicts: paidConflicts.map(p => ({
            fromMemberId: p.fromMemberId,
            toMemberId: p.toMemberId,
            paidAmount: p.amount,
            nextAmount: nextByPair.get(pairKey(p))?.amount ?? 0,
          })),
        })
      }
      if (paidConflicts.length) {
        return NextResponse.json(
          {
            error:
              "支払い済みの金額や立替者が変わります。変更内容を確認し、該当する支払いを未払いに戻してから会計を更新してください。",
          },
          { status: 409 },
        )
      }
      // Preserve record IDs and paid timestamps for unchanged obligations.
      for (const old of existing) {
        // A stale Web, LINE or MCP action includes only the previous payment ID. It must
        // never be able to confirm a different amount, even for the same two people.
        const key = pairKey(old)
        if (nextByPair.get(key)?.amount === old.amount) continue
        await db.delete(payments).where(eq(payments.id, old.id))
        byPair.delete(key)
      }
      const inserted: (typeof payments.$inferSelect)[] = []
      for (const value of paymentValues) {
        const old = byPair.get(pairKey(value))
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
        bill,
        memberCount: members.length,
        payerId: mainPayerId,
        payerName: payer.displayName,
        payers,
        splitMode,
        settings,
      })
    },
    userId,
    { emit: !options.dryRun },
  )
}

export async function getSettlement(userId: string, tableId: string) {
  return tableRead(tx => readSettlement(tx, userId, tableId))
}

async function readSettlement(db: TableReader, userId: string, tableId: string) {
  // Verify membership
  const [member] = await db
    .select({ id: tableMembers.id })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
    .limit(1)

  if (!member) {
    return NextResponse.json({ error: "このテーブルに参加していません" }, { status: 403 })
  }

  // Get table settings
  const [tableRow] = await db
    .select({
      billingSettings: tables.billingSettings,
      settlementSettings: tables.settlementSettings,
      isArchived: tables.isArchived,
      ownerUserId: tables.ownerUserId,
    })
    .from(tables)
    .where(eq(tables.id, tableId))
    .limit(1)

  if (tableRow?.isArchived && tableRow.ownerUserId !== userId) {
    return NextResponse.json({ error: "このテーブルはアーカイブされています" }, { status: 403 })
  }

  const settings =
    (tableRow?.settlementSettings as {
      payerId?: string
      payers?: SettlementPayer[]
      splitMode?: string
      memberWeights?: Record<string, string>
      exemptMemberId?: string | null
      funAdjustment?: FunAdjustment
      totalAmount?: number
      bill?: Bill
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
    .orderBy(tableMembers.joinedAt, tableMembers.id)
  paymentsData.sort(byMemberOrder(memberNames))

  const nameMap = Object.fromEntries(memberNames.map(m => [m.id, m.displayName]))

  // Get order totals
  const allOrders = await db
    .select({
      id: orders.id,
      memberId: orders.memberId,
      lineTotal: orders.lineTotal,
      updatedAt: orders.updatedAt,
    })
    .from(orders)
    .where(and(eq(orders.tableId, tableId), isNull(orders.deletedAt)))

  const currentBill = calculateBill(
    allOrders.reduce((s, o) => s + o.lineTotal, 0),
    tableRow?.billingSettings,
    memberNames.length,
  )
  const totalAmount = settings.totalAmount ?? currentBill.totalAmount

  // Determine payer（複数人で払った会計では、いちばん多く払った人）
  const payerMemberId = settings.payers?.length
    ? (settings.payerId ?? settings.payers[0].memberId)
    : paymentsData.length > 0
      ? paymentsData[0].toMemberId
      : settings.payerId || null
  const payerName = payerMemberId ? (nameMap[payerMemberId] ?? "不明") : null

  // Determine split mode
  const recordSplitMode =
    paymentsData.length > 0 ? paymentsData[0].splitMode || "equal" : settings.splitMode || "equal"

  // 各自の負担額。複数人で払った会計では、支払い行の額は「送金額」で負担額とは違うので、保存した負担額だけを使う。
  const memberAmounts: Record<string, number> = { ...settings.memberAmounts }
  if (!settings.payers || settings.payers.length <= 1) {
    for (const p of paymentsData) {
      memberAmounts[p.fromMemberId] = p.amount
    }
    if (payerMemberId) {
      const othersTotal = paymentsData.reduce((s, p) => s + p.amount, 0)
      memberAmounts[payerMemberId] =
        settings.memberAmounts?.[payerMemberId] ?? Math.max(0, totalAmount - othersTotal)
    }
  }
  const payers = (
    settings.payers?.length
      ? settings.payers
      : payerMemberId
        ? [{ memberId: payerMemberId, amount: totalAmount }]
        : []
  ).map(p => ({ ...p, name: nameMap[p.memberId] ?? "不明" }))

  const enriched = paymentsData.map(p => ({
    ...p,
    fromName: nameMap[p.fromMemberId] ?? "不明",
    toName: nameMap[p.toMemberId] ?? "不明",
  }))

  return NextResponse.json({
    data: enriched,
    revision: settlementRevision(tableRow?.settlementSettings),
    needsRecalculation:
      !!payerMemberId &&
      !matchesSettlementSnapshot(
        settings.snapshot,
        memberNames,
        allOrders,
        tableRow?.billingSettings,
      ),
    memberAmounts,
    totalAmount,
    bill:
      settings.bill ??
      (settings.totalAmount !== undefined ? calculateBill(settings.totalAmount) : currentBill),
    memberCount: memberNames.length,
    payerId: payerMemberId,
    payerName,
    payers,
    splitMode: recordSplitMode,
    settings,
  })
}

/** 支払い済み／未払いを切り替える。幹事・払う本人・受け取る人・その人を代理で追加した人ができる。 */
export async function setPaymentPaid(
  userId: string,
  paymentId: string,
  isPaid: boolean,
  expectedTableId?: string,
) {
  const [initial] = await db
    .select({ tableId: payments.tableId })
    .from(payments)
    .where(eq(payments.id, paymentId))
  if (!initial || (expectedTableId && initial.tableId !== expectedTableId))
    return NextResponse.json({ error: "支払いが見つかりません" }, { status: 404 })
  return tableWrite(
    initial.tableId,
    "payment:updated",
    async tx => {
      const [table] = await tx
        .select()
        .from(tables)
        .where(eq(tables.id, initial.tableId))
        .for("update")
      if (!table || table.isArchived)
        return NextResponse.json({ error: "この会計は編集できません" }, { status: 403 })
      const [member] = await tx
        .select()
        .from(tableMembers)
        .where(and(eq(tableMembers.tableId, table.id), eq(tableMembers.userId, userId)))
      if (!member) return NextResponse.json({ error: "参加者だけが変更できます" }, { status: 403 })
      const [payment] = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, paymentId))
        .for("update")
      if (!payment)
        return NextResponse.json(
          { error: "会計が変更されました。再読み込みしてください" },
          { status: 409 },
        )
      const parties = await tx.select().from(tableMembers).where(eq(tableMembers.tableId, table.id))
      if (
        !parties.some(
          p =>
            (p.id === payment.fromMemberId || p.id === payment.toMemberId) &&
            canManageMember(userId, table.ownerUserId, p),
        )
      ) {
        return NextResponse.json({ error: "この支払いを変更する権限がありません" }, { status: 403 })
      }
      if (isPaid && !payment.isPaid) {
        const members = await tx
          .select({ id: tableMembers.id, displayName: tableMembers.displayName })
          .from(tableMembers)
          .where(eq(tableMembers.tableId, table.id))
        const activeOrders = await tx
          .select({
            id: orders.id,
            memberId: orders.memberId,
            lineTotal: orders.lineTotal,
            updatedAt: orders.updatedAt,
          })
          .from(orders)
          .where(and(eq(orders.tableId, table.id), isNull(orders.deletedAt)))
        const settings = table.settlementSettings as { snapshot?: string } | null
        if (
          !matchesSettlementSnapshot(
            settings?.snapshot,
            members,
            activeOrders,
            table.billingSettings,
          )
        ) {
          return NextResponse.json(
            {
              error: "注文や参加者が変わっています。会計を更新してから支払いを記録してください",
              code: "stale_settlement",
            },
            { status: 409 },
          )
        }
      }
      const [saved] = await tx
        .update(payments)
        .set({ isPaid, paidAt: isPaid ? payment.paidAt || new Date() : null })
        .where(eq(payments.id, paymentId))
        .returning()
      return NextResponse.json({ success: true, data: saved })
    },
    userId,
  )
}
