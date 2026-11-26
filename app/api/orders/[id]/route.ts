import { readJson } from "@/lib/security/read-json";
import { NextResponse } from "next/server"
import { z } from "zod"
import { db } from "@/lib/db"
import { orders, tables, tableMembers } from "@/lib/db/schema"
import { eq, and, isNull } from "drizzle-orm"
import { requestUserId } from "@/lib/auth/request-user"
import { tableWrite } from "@/lib/db/table-write"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { calculateBill } from "@/lib/utils/billing"
import { orderTotal } from "@/lib/utils/money"
import { canManageMember } from "@/lib/auth/table-policy"

const updatesSchema = z.object({
  item_name: z.string().trim().max(200).nullable().optional(),
  unit_price: z.number().int().min(0).max(10_000_000).optional(),
  quantity: z.number().int().min(1).max(10_000).optional(),
  member_id: z.string().uuid().optional(),
  expected_updated_at: z.string().datetime({ offset: true }).optional(),
}).strict()

type Context = { params: Promise<{ id: string }> }

async function mutate(request: Request, context: Context, remove: boolean) {
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail
  const userId = await requestUserId(request)
  if (!userId) return NextResponse.json({ error: "認証が必要です" }, { status: 401 })
  const { id } = await context.params
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "注文IDが不正です" }, { status: 400 })
  const body = remove ? {} : await readJson(request)
  const parsed = updatesSchema.safeParse(body && typeof body === "object" && "updates" in body ? body.updates : body)
  if (!parsed.success) return NextResponse.json({ error: "品名・単価・数量を確認してください" }, { status: 400 })
  const [initial] = await db.select({ tableId: orders.tableId }).from(orders).where(eq(orders.id, id))
  if (!initial) return NextResponse.json({ error: "注文が見つかりません" }, { status: 404 })
  return tableWrite(initial.tableId, remove ? "order:deleted" : "order:updated", async tx => {
    const [table] = await tx.select().from(tables).where(eq(tables.id, initial.tableId))
    const [caller] = await tx.select().from(tableMembers).where(and(eq(tableMembers.tableId, initial.tableId), eq(tableMembers.userId, userId)))
    if (!caller && table.ownerUserId !== userId) return NextResponse.json({ error: "参加者ではありません" }, { status: 403 })
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, id), isNull(orders.deletedAt)))
    if (!order) return NextResponse.json({ error: "注文が削除されています" }, { status: 404 })
    const [member] = await tx.select().from(tableMembers).where(eq(tableMembers.id, order.memberId))
    if (order.createdByUserId !== userId && !canManageMember(userId, table.ownerUserId, member)) return NextResponse.json({ error: "注文を変更する権限がありません" }, { status: 403 })
    if (remove) {
      await tx.update(orders).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(orders.id, id))
      return NextResponse.json({ success: true })
    }
    if (order.sharedGroupId) return NextResponse.json({ error: "共有注文は全体を選んで編集してください" }, { status: 409 })
    const data = parsed.data
    if (!data.expected_updated_at || new Date(data.expected_updated_at).getTime() !== order.updatedAt.getTime()) {
      return NextResponse.json({ error: "注文が更新されています。一覧を確認して編集し直してください。入力は保持しています。" }, { status: 409 })
    }
    const memberId = data.member_id ?? order.memberId
    if (memberId !== order.memberId) {
      const [target] = await tx.select().from(tableMembers).where(and(eq(tableMembers.id, memberId), eq(tableMembers.tableId, order.tableId)))
      if (!target || !canManageMember(userId, table.ownerUserId, target)) return NextResponse.json({ error: "この参加者へ注文を移す権限がありません" }, { status: 403 })
    }
    const unitPrice = data.unit_price ?? order.unitPrice
    const quantity = data.quantity ?? order.quantity
    let lineTotal: number
    try {
      lineTotal = orderTotal(unitPrice, quantity)
      const active = await tx.select({ id: orders.id, total: orders.lineTotal }).from(orders)
        .where(and(eq(orders.tableId, table.id), isNull(orders.deletedAt)))
      calculateBill(active.reduce((sum, row) => sum + (row.id === id ? lineTotal : row.total), 0), table.billingSettings)
    } catch { return NextResponse.json({ error: "注文の合計額が上限を超えています" }, { status: 400 }) }
    const [saved] = await tx.update(orders).set({ memberId, itemName: data.item_name === undefined ? order.itemName : data.item_name, unitPrice, quantity, lineTotal, sourceUnitPrice: unitPrice, sourceQuantity: quantity, updatedAt: new Date() }).where(eq(orders.id, id)).returning()
    return NextResponse.json({ success: true, data: saved })
  }, userId)
}

export const PATCH = (request: Request, context: Context) => mutate(request, context, false)
export const DELETE = (request: Request, context: Context) => mutate(request, context, true)
