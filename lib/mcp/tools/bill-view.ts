import { and, eq, isNull } from "drizzle-orm"
import { db } from "@/lib/db"
import { menuItems, orders, tableMembers, tables } from "@/lib/db/schema"
import { calculateBill } from "@/lib/utils/billing"
import { groupMenuByCategory } from "@/lib/menu/types"
import type { Actor } from "@/lib/oauth/server"

// 会計・参加者・メニューの読み取りと、AI アプリに返す形への変換。

export async function tableRow(tableId: string) {
  const [row] = await db.select().from(tables).where(eq(tables.id, tableId))
  return row
}

type MemberRow = typeof tableMembers.$inferSelect

export async function loadMembers(tableId: string) {
  return db
    .select()
    .from(tableMembers)
    .where(eq(tableMembers.tableId, tableId))
    .orderBy(tableMembers.joinedAt, tableMembers.id)
}

export function memberView(m: MemberRow, actor: Actor, ownerId: string | null) {
  // canAddOrdersFor は、以前に配った注文の画面が読むので残す。参加者ならだれの名義でも注文できる。
  return {
    memberId: m.id,
    displayName: m.displayName,
    isSelf: m.userId === actor.userId,
    isOrganizer: m.userId !== null && m.userId === ownerId,
    isProxy: m.userId === null,
    canAddOrdersFor: true,
  }
}

export async function activeOrderSubtotal(tableId: string) {
  const rows = await db
    .select({ total: orders.lineTotal })
    .from(orders)
    .where(and(eq(orders.tableId, tableId), isNull(orders.deletedAt)))
  return rows.reduce((s, r) => s + r.total, 0)
}

export function billView(bill: ReturnType<typeof calculateBill>) {
  return {
    orderSubtotal: bill.orderSubtotal,
    coverCount: bill.coverCount,
    coverUnitPrice: bill.coverUnitPrice,
    coverSubtotal: bill.coverSubtotal,
    chargeCount: bill.chargeCount ?? 0,
    chargeUnitPrice: bill.chargeUnitPrice ?? 0,
    chargeSubtotal: bill.chargeSubtotal ?? 0,
    taxMode: bill.taxMode,
    taxRate: bill.taxRate,
    taxAmount: bill.taxAmount,
    totalAmount: bill.totalAmount,
  }
}

export async function activeMenu(tableId: string) {
  return db
    .select({
      id: menuItems.id,
      name: menuItems.name,
      unitPrice: menuItems.unitPrice,
      category: menuItems.category,
      version: menuItems.version,
    })
    .from(menuItems)
    .where(and(eq(menuItems.tableId, tableId), isNull(menuItems.deletedAt)))
    .orderBy(menuItems.sortOrder, menuItems.createdAt, menuItems.id)
}

export function menuView(items: Awaited<ReturnType<typeof activeMenu>>) {
  return groupMenuByCategory(items).map(group => ({
    category: group.category ?? "その他",
    items: group.items.map(item => ({
      menuItemId: item.id,
      name: item.name,
      unitPrice: item.unitPrice,
    })),
  }))
}
