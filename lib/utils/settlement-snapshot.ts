import { createHash } from "node:crypto"
import { billingSnapshot, type StoredBillingSettings } from "./billing"

// Replacing an order with another of the same price invalidates the old receipt.
export function settlementSnapshot(
  members: { id: string; displayName: string }[],
  orders: { id: string; memberId: string; lineTotal: number; updatedAt: Date }[],
  billing?: StoredBillingSettings | null,
) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        members: [...members].sort((a, b) => a.id.localeCompare(b.id)),
        orders: [...orders].sort((a, b) => a.id.localeCompare(b.id)),
        billing: billingSnapshot(billing),
      }),
    )
    .digest("hex")
}

// Before billing was added, settlements stored sorted member IDs and order revisions as JSON.
export function matchesSettlementSnapshot(
  saved: string | undefined,
  members: Parameters<typeof settlementSnapshot>[0],
  orders: Parameters<typeof settlementSnapshot>[1],
  billing?: StoredBillingSettings | null,
): boolean {
  if (!saved) return false
  if (!saved.startsWith("{")) return saved === settlementSnapshot(members, orders, billing)
  if (billingSnapshot(billing)) return false
  return (
    saved ===
    JSON.stringify({
      members: members.map(member => member.id).sort(),
      orders: orders
        .map(order => [order.id, order.memberId, order.lineTotal, order.updatedAt.toISOString()])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    })
  )
}
