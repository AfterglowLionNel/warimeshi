import "server-only"
import { and, eq, isNull } from "drizzle-orm"
import { tableRead, type TableReader } from "@/lib/db/table-read"
import { byMemberOrder } from "@/lib/utils/settlement-transfers"
import { orders, payments, tableMembers, tables } from "@/lib/db/schema"
import { calculateBill, type Bill } from "@/lib/utils/billing"
import { matchesSettlementSnapshot } from "@/lib/utils/settlement-snapshot"
import type { FunAdjustment } from "@/lib/utils/bill-adjustments"

// 会計の記録ページ（/record/<token>）と MCP の書き出し（export_bill）が使う、読み取りだけの内容。
// 記録ページはログインを求めないので、招待コード・パスワード・利用者の ID・メールアドレスは一切返さない。

// false にすると、記録ページと共有の開始（Web の API と MCP の share_record）をまとめて止められる。
export const RECORD_PAGE_READY = true

export type BillRecord = {
  name: string
  eventDate: string
  bill: Bill
  // none: まだ精算していない / confirmed: 精算済み / stale: 精算のあとに注文や参加者が変わった
  settlement: "none" | "confirmed" | "stale"
  payerName: string | null
  // 店に払った人と、それぞれが払った額。1人のときは1件。
  payers: { name: string; amount: number }[]
  payeeNote: string | null
  adjustments: string[]
  members: {
    name: string
    isPayer: boolean
    // 精算で決まった負担額。精算前は null。
    amount: number | null
    // 受け取る人に払ったか。払う必要が無い人と精算前は null。
    paid: boolean | null
    orderSubtotal: number
    orders: {
      itemName: string | null
      quantity: number
      amount: number
      sharedWith: number | null
    }[]
  }[]
  transfers: { from: string; to: string; amount: number; isPaid: boolean }[]
  // 品ごとの合計。シェアした料理は1品として数える。単価が分からないもの（合計だけ入れた共有注文）は null。
  items: { itemName: string | null; unitPrice: number | null; quantity: number; amount: number }[]
}

type Settings = {
  payerId?: string
  payers?: { memberId: string; amount: number }[]
  exemptMemberId?: string | null
  funAdjustment?: FunAdjustment
  bill?: Bill
  snapshot?: string
  memberAmounts?: Record<string, number>
}

function adjustmentTexts(settings: Settings, names: Map<string, string>) {
  const texts: string[] = []
  const exempt = settings.exemptMemberId ? names.get(settings.exemptMemberId) : undefined
  if (exempt) texts.push(`${exempt} は支払い0円`)
  const fun = settings.funAdjustment
  const target = fun?.targetMemberId ? names.get(fun.targetMemberId) : undefined
  if (fun && target) {
    if (fun.type === "remainder_roulette") texts.push(`${target} が100円未満の端数を担当`)
    else if (fun.type === "full_burden_roulette") texts.push(`${target} が全額担当`)
    else if (fun.type === "lucky_discount" || fun.type === "organizer_bonus")
      texts.push(`${target} が${(fun.amount || 500).toLocaleString("ja-JP")}円引き`)
  }
  return texts
}

// 同じ人が同じ品を何度も頼んだ分は、1行にまとめて数を足す（品名・単価・シェアの人数が同じもの）。
function mergeSameItems(
  rows: {
    itemName: string | null
    unitPrice: number
    quantity: number
    amount: number
    sharedWith: number | null
  }[],
) {
  const merged = new Map<string, BillRecord["members"][number]["orders"][number]>()
  for (const row of rows) {
    const key = JSON.stringify([row.itemName, row.unitPrice, row.sharedWith])
    const found = merged.get(key)
    if (found) {
      found.quantity += row.quantity
      found.amount += row.amount
    } else
      merged.set(key, {
        itemName: row.itemName,
        quantity: row.quantity,
        amount: row.amount,
        sharedWith: row.sharedWith,
      })
  }
  return [...merged.values()]
}

type ItemRow = {
  itemName: string | null
  unitPrice: number
  quantity: number
  lineTotal: number
  sharedGroupId: string | null
  sourceUnitPrice: number | null
  sourceQuantity: number | null
}
// 品名と単価が同じ注文をまとめる。シェアした料理は、分ける前の単価と数量で1回だけ数える。
function itemTotals(rows: ItemRow[]) {
  const merged = new Map<string, BillRecord["items"][number]>()
  const seen = new Set<string>()
  for (const row of rows) {
    let unitPrice: number | null = row.unitPrice,
      quantity = row.quantity,
      amount = row.lineTotal
    if (row.sharedGroupId) {
      if (seen.has(row.sharedGroupId)) continue
      seen.add(row.sharedGroupId)
      amount = rows
        .filter(other => other.sharedGroupId === row.sharedGroupId)
        .reduce((sum, other) => sum + other.lineTotal, 0)
      const known =
        row.sourceUnitPrice !== null &&
        row.sourceQuantity !== null &&
        row.sourceUnitPrice * row.sourceQuantity === amount
      unitPrice = known ? row.sourceUnitPrice : null
      quantity = known ? row.sourceQuantity! : 1
    }
    const key = JSON.stringify([row.itemName, unitPrice])
    const found = merged.get(key)
    if (found) {
      found.quantity += quantity
      found.amount += amount
    } else merged.set(key, { itemName: row.itemName, unitPrice, quantity, amount })
  }
  return [...merged.values()]
}

export async function getRecordByToken(token: string): Promise<BillRecord | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null
  return tableRead(async db => {
    const [table] = await db.select().from(tables).where(eq(tables.recordToken, token)).limit(1)
    return table ? buildRecord(db, table) : null
  })
}

/** LINE のグループにつないだ会計の内容。幹事がグループにつないだことを確かめてから呼ぶ。アーカイブ済みは null。 */
export async function getRecordForLinkedTable(tableId: string): Promise<BillRecord | null> {
  return tableRead(async db => {
    const [table] = await db.select().from(tables).where(eq(tables.id, tableId)).limit(1)
    return table && !table.isArchived ? buildRecord(db, table) : null
  })
}

/** 会計の参加者が、自分の参加している会計を書き出すときの内容。参加していない会計と、幹事以外から見たアーカイブ済みの会計は null。 */
export async function getRecordForMember(
  userId: string,
  tableId: string,
): Promise<BillRecord | null> {
  return tableRead(async db => {
    const [row] = await db
      .select({ table: tables })
      .from(tables)
      .innerJoin(
        tableMembers,
        and(eq(tableMembers.tableId, tables.id), eq(tableMembers.userId, userId)),
      )
      .where(eq(tables.id, tableId))
      .limit(1)
    if (!row || (row.table.isArchived && row.table.ownerUserId !== userId)) return null
    return buildRecord(db, row.table)
  })
}

async function buildRecord(
  db: TableReader,
  table: typeof tables.$inferSelect,
): Promise<BillRecord> {
  const members = await db
    .select({ id: tableMembers.id, displayName: tableMembers.displayName })
    .from(tableMembers)
    .where(eq(tableMembers.tableId, table.id))
    .orderBy(tableMembers.joinedAt, tableMembers.id)
  const activeOrders = await db
    .select({
      id: orders.id,
      memberId: orders.memberId,
      itemName: orders.itemName,
      unitPrice: orders.unitPrice,
      quantity: orders.quantity,
      lineTotal: orders.lineTotal,
      sharedGroupId: orders.sharedGroupId,
      sourceUnitPrice: orders.sourceUnitPrice,
      sourceQuantity: orders.sourceQuantity,
      updatedAt: orders.updatedAt,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(and(eq(orders.tableId, table.id), isNull(orders.deletedAt)))
    .orderBy(orders.createdAt, orders.id)
  const paymentRows = await db
    .select({
      fromMemberId: payments.fromMemberId,
      toMemberId: payments.toMemberId,
      amount: payments.amount,
      isPaid: payments.isPaid,
    })
    .from(payments)
    .where(eq(payments.tableId, table.id))
  paymentRows.sort(byMemberOrder(members))

  const settings = (table.settlementSettings as Settings | null) ?? {}
  const names = new Map(members.map(m => [m.id, m.displayName]))
  const payerId = settings.payers?.length
    ? (settings.payerId ?? settings.payers[0].memberId)
    : (paymentRows[0]?.toMemberId ?? settings.payerId ?? null)
  const paidBy = settings.payers?.length
    ? settings.payers
    : payerId
      ? [
          {
            memberId: payerId,
            amount: settings.memberAmounts
              ? Object.values(settings.memberAmounts).reduce((sum, v) => sum + v, 0)
              : 0,
          },
        ]
      : []
  const payerIds = new Set(paidBy.map(p => p.memberId))
  const settled = !!payerId && !!settings.memberAmounts
  // 照合の要約は項目の並びまで含めて作るので、精算と同じ4項目だけを渡す。
  const fresh =
    settled &&
    matchesSettlementSnapshot(
      settings.snapshot,
      members,
      activeOrders.map(o => ({
        id: o.id,
        memberId: o.memberId,
        lineTotal: o.lineTotal,
        updatedAt: o.updatedAt,
      })),
      table.billingSettings,
    )
  const settlement: BillRecord["settlement"] = !settled ? "none" : fresh ? "confirmed" : "stale"
  const currentBill = calculateBill(
    activeOrders.reduce((sum, o) => sum + o.lineTotal, 0),
    table.billingSettings,
    members.length,
  )
  const groupSize = new Map<string, number>()
  for (const o of activeOrders)
    if (o.sharedGroupId) groupSize.set(o.sharedGroupId, (groupSize.get(o.sharedGroupId) ?? 0) + 1)
  // 払う側の人は、自分の送金がすべて済んでいれば「支払い済み」。
  const paidState = new Map<string, boolean>()
  for (const p of paymentRows)
    paidState.set(p.fromMemberId, (paidState.get(p.fromMemberId) ?? true) && p.isPaid)

  return {
    name: table.name,
    eventDate: table.eventDate.toISOString().split("T")[0],
    // 精算済みなら精算したときの内訳を、まだなら今の注文からの内訳を出す。
    bill: settlement === "confirmed" && settings.bill ? settings.bill : currentBill,
    settlement,
    payerName: settled && payerId ? (names.get(payerId) ?? null) : null,
    payers: settled
      ? paidBy
          .filter(p => names.has(p.memberId))
          .map(p => ({ name: names.get(p.memberId)!, amount: p.amount }))
      : [],
    payeeNote: table.payeeNote,
    adjustments: settled ? adjustmentTexts(settings, names) : [],
    members: members.map(m => {
      const own = activeOrders.filter(o => o.memberId === m.id)
      return {
        name: m.displayName,
        isPayer: settled && payerIds.has(m.id),
        amount: settled ? (settings.memberAmounts?.[m.id] ?? 0) : null,
        paid: settled && paidState.has(m.id) ? paidState.get(m.id)! : null,
        orderSubtotal: own.reduce((sum, o) => sum + o.lineTotal, 0),
        orders: mergeSameItems(
          own.map(o => ({
            itemName: o.itemName,
            unitPrice: o.unitPrice,
            quantity: o.quantity,
            amount: o.lineTotal,
            sharedWith: o.sharedGroupId ? (groupSize.get(o.sharedGroupId) ?? null) : null,
          })),
        ),
      }
    }),
    transfers: settled
      ? paymentRows
          .filter(p => names.has(p.fromMemberId) && names.has(p.toMemberId))
          .map(p => ({
            from: names.get(p.fromMemberId)!,
            to: names.get(p.toMemberId)!,
            amount: p.amount,
            isPaid: p.isPaid,
          }))
      : [],
    items: itemTotals(activeOrders),
  }
}
