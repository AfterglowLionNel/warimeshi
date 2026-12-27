import type { SoloOrder } from "@/lib/types/solo"
import { orderTotal } from "@/lib/utils/money"

export type SoloOrderChanges = Partial<Pick<SoloOrder, "itemName" | "unitPrice" | "quantity">>

// Called with the latest stored orders inside the session's Web Lock.
export function applySoloOrderUpdate(
  orders: SoloOrder[],
  id: string,
  updates: SoloOrderChanges,
  expected: SoloOrder,
): SoloOrder[] {
  const current = orders.find(order => order.id === id)
  if (!current) {
    throw new Error(
      "保存データからこの注文が削除されています。入力は保持しています。閉じて最新の注文を確認してください。",
    )
  }
  const fields = ["itemName", "unitPrice", "quantity"] as const
  if (fields.some(field => updates[field] !== undefined && current[field] !== expected[field])) {
    throw new Error(
      "保存データのこの項目は別の画面で変更されています。入力は保持しています。閉じて最新の注文を確認してください。",
    )
  }
  const next = { ...current, ...updates }
  return orders.map(order =>
    order.id === id ? { ...next, lineTotal: orderTotal(next.unitPrice, next.quantity) } : order,
  )
}

export function removeSoloOrder(orders: SoloOrder[], expected: SoloOrder) {
  const row = orders.find(o => o.id === expected.id)
  if (
    !row ||
    row.itemName !== expected.itemName ||
    row.quantity !== expected.quantity ||
    row.unitPrice !== expected.unitPrice
  ) {
    throw new Error("保存データの注文が変わりました。最新の内容を確認してから削除してください。")
  }
  return orders.filter(o => o.id !== expected.id)
}

export function restoreSoloOrder(orders: SoloOrder[], deleted: SoloOrder) {
  if (orders.some(order => order.id === deleted.id)) return orders
  return [...orders, deleted].sort((a, b) => a.createdAt - b.createdAt)
}
