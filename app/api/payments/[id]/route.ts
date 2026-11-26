import { readJson } from "@/lib/security/read-json";
import { NextResponse } from "next/server"
import { z } from "zod"
import { db } from "@/lib/db"
import { orders, payments, tableMembers, tables } from "@/lib/db/schema"
import { eq, and, isNull } from "drizzle-orm"
import { requestUserId } from "@/lib/auth/request-user"
import { tableWrite } from "@/lib/db/table-write"
import { canManageMember } from "@/lib/auth/table-policy"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { matchesSettlementSnapshot } from "@/lib/utils/settlement-snapshot"

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail
  const userId = await requestUserId(request)
  if (!userId) return NextResponse.json({ error: "認証が必要です" }, { status: 401 })
  const { id } = await params
  const parsed = z.object({ isPaid: z.boolean() }).strict().safeParse(await readJson(request))
  if (!z.string().uuid().safeParse(id).success || !parsed.success) {
    return NextResponse.json({ error: "入力を確認してください" }, { status: 400 })
  }
  const [initial] = await db.select({ tableId: payments.tableId }).from(payments).where(eq(payments.id, id))
  if (!initial) return NextResponse.json({ error: "支払いが見つかりません" }, { status: 404 })
  return tableWrite(initial.tableId, "payment:updated", async (tx) => {
    const [table] = await tx.select().from(tables).where(eq(tables.id, initial.tableId)).for("update")
    if (!table || table.isArchived) return NextResponse.json({ error: "この会計は編集できません" }, { status: 403 })
    const [member] = await tx.select().from(tableMembers).where(and(eq(tableMembers.tableId, table.id), eq(tableMembers.userId, userId)))
    if (!member) return NextResponse.json({ error: "参加者だけが変更できます" }, { status: 403 })
    const [payment] = await tx.select().from(payments).where(eq(payments.id, id)).for("update")
    if (!payment) return NextResponse.json({ error: "会計が変更されました。再読み込みしてください" }, { status: 409 })
    const parties = await tx.select().from(tableMembers).where(eq(tableMembers.tableId, table.id))
    if (!parties.some(p => (p.id === payment.fromMemberId || p.id === payment.toMemberId) && canManageMember(userId, table.ownerUserId, p))) {
      return NextResponse.json({ error: "この支払いを変更する権限がありません" }, { status: 403 })
    }
    if (parsed.data.isPaid && !payment.isPaid) {
      const members = await tx.select({ id: tableMembers.id, displayName: tableMembers.displayName }).from(tableMembers).where(eq(tableMembers.tableId, table.id))
      const activeOrders = await tx.select({ id: orders.id, memberId: orders.memberId, lineTotal: orders.lineTotal, updatedAt: orders.updatedAt }).from(orders).where(and(eq(orders.tableId, table.id), isNull(orders.deletedAt)))
      const settings = table.settlementSettings as { snapshot?: string } | null
      if (!matchesSettlementSnapshot(settings?.snapshot, members, activeOrders, table.billingSettings)) {
        return NextResponse.json({ error: "注文やメンバーが変わっています。会計を更新してから支払いを記録してください" }, { status: 409 })
      }
    }
    const [saved] = await tx.update(payments).set({
      isPaid: parsed.data.isPaid,
      paidAt: parsed.data.isPaid ? payment.paidAt || new Date() : null,
    }).where(eq(payments.id, id)).returning()
    return NextResponse.json({ success: true, data: saved })
  }, userId)
}
