import type { Order } from "@/lib/types/group"
import { sharedOrderSource } from "./shared-order"

export type DisplayOrder = {
  key: string
  orders: Order[]
  memberNames: string[]
  itemName: string | null
  totalAmount: number
  isGrouped: boolean
  source: ReturnType<typeof sharedOrderSource>
}

export type OrderSort = "created_at" | "display_name" | "amount" | "quantity"

export function groupOrderLines(orders: readonly Order[]): DisplayOrder[] {
  // Preserve each dish, including every share needed to edit it safely.
  const dishes = new Map<string, Order[]>()
  for (const order of orders) {
    const key = order.shared_group_id || order.id
    const lines = dishes.get(key)
    if (lines) lines.push(order)
    else dishes.set(key, [order])
  }
  return Array.from(dishes, ([key, lines]) => {
    const first = lines[0]
    const isGrouped = !!first.shared_group_id
    return {
      key,
      orders: lines,
      isGrouped,
      itemName: first.item_name,
      memberNames: lines.map(o => o.member?.display_name || "不明"),
      totalAmount: lines.reduce((sum, line) => sum + line.line_total, 0),
      source: isGrouped
        ? sharedOrderSource(lines)
        : { unitPrice: first.unit_price, quantity: first.quantity },
    }
  })
}

export function filterOrders(
  entries: readonly DisplayOrder[],
  memberId: string | null,
  search: string,
  sort: OrderSort,
  direction: "asc" | "desc",
) {
  const normalize = (s: string) => s.normalize("NFKC").toLowerCase()
  const query = normalize(search.trim())
  const selected = entries.filter(
    entry =>
      (!memberId || entry.orders.some(o => o.member_id === memberId)) &&
      (!query ||
        normalize(entry.itemName || "品名なし").includes(query) ||
        entry.memberNames.some(name => normalize(name).includes(query))),
  )
  const sign = direction === "asc" ? 1 : -1
  return selected.sort((a, b) => {
    switch (sort) {
      case "display_name":
        return sign * a.memberNames[0].localeCompare(b.memberNames[0], "ja")
      case "amount":
        return sign * (a.totalAmount - b.totalAmount)
      case "quantity":
        // A partial shared dish has no reliable original quantity. Put it last in either direction.
        if (!a.source || !b.source) return Number(!!b.source) - Number(!!a.source)
        return sign * (a.source.quantity - b.source.quantity)
      case "created_at":
        return sign * (Date.parse(a.orders[0].created_at) - Date.parse(b.orders[0].created_at))
    }
  })
}
