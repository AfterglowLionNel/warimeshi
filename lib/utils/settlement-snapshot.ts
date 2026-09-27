import { createHash } from "node:crypto"
import { billingSnapshot, type BillingSettings } from "./billing"

// Replacing an order with another of the same price invalidates the old receipt.
export function settlementSnapshot(
  members: { id: string; displayName: string }[],
  orders: { id: string; memberId: string; lineTotal: number; updatedAt: Date }[],
  billing?: BillingSettings | null,
) {
  return createHash("sha256").update(JSON.stringify({
    members: [...members].sort((a, b) => a.id.localeCompare(b.id)),
    orders: [...orders].sort((a, b) => a.id.localeCompare(b.id)),
    billing: billingSnapshot(billing),
  })).digest("hex")
}
