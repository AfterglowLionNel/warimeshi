import { z } from "zod"
import { allocateYen, MAX_ORDER_TOTAL, MAX_PAYMENT_AMOUNT } from "./money"

export const billingSettingsSchema = z.object({
  taxMode: z.enum(["included", "excluded"]),
  taxRate: z.union([z.literal(8), z.literal(10)]),
  coverCount: z.number().int().min(0).max(10000),
  coverUnitPrice: z.number().int().min(0).max(10_000_000),
}).strict().refine(v => v.coverCount * v.coverUnitPrice <= MAX_ORDER_TOTAL, "お通しの合計は1億円以下にしてください")

export type BillingSettings = z.infer<typeof billingSettingsSchema>
export const DEFAULT_BILLING: BillingSettings = { taxMode: "included", taxRate: 10, coverCount: 0, coverUnitPrice: 0 }

// Only absence denotes a legacy table. Invalid data must not silently change a bill.
export function billingSettings(value?: BillingSettings | null): BillingSettings {
  return value == null ? { ...DEFAULT_BILLING } : billingSettingsSchema.parse(value)
}

export function calculateBill(orderSubtotal: number, value?: BillingSettings | null) {
  const settings = billingSettings(value)
  if (!Number.isSafeInteger(orderSubtotal) || orderSubtotal < 0) throw new RangeError("注文の合計が不正です")
  const coverSubtotal = settings.coverCount * settings.coverUnitPrice
  const subtotal = orderSubtotal + coverSubtotal
  if (!Number.isSafeInteger(subtotal) || subtotal > MAX_PAYMENT_AMOUNT) throw new RangeError("会計の合計額が対応範囲を超えています")
  const taxAmount = settings.taxMode === "excluded" ? Math.floor(subtotal * settings.taxRate / 100) : 0
  const totalAmount = subtotal + taxAmount
  if (totalAmount > MAX_PAYMENT_AMOUNT) throw new RangeError("税込合計額が対応範囲を超えています")
  const [orderTax, coverTax] = subtotal > 0 ? allocateYen(taxAmount, [orderSubtotal, coverSubtotal]) : [0, 0]
  return { orderSubtotal, coverSubtotal, taxAmount, totalAmount, orderGross: orderSubtotal + orderTax, coverGross: coverSubtotal + coverTax, ...settings }
}

export type Bill = ReturnType<typeof calculateBill>

export function splitBill(bill: Bill, weights: readonly number[], mode: "equal" | "weighted") {
  if (mode === "equal") return allocateYen(bill.totalAmount, weights.map(() => 1))
  const food = allocateYen(bill.orderGross, weights)
  const cover = allocateYen(bill.coverGross, weights.map(() => 1))
  return food.map((value, index) => value + cover[index])
}

export function billingSnapshot(value?: BillingSettings | null) {
  const settings = billingSettings(value)
  if (settings.taxMode === "included" && settings.coverCount * settings.coverUnitPrice === 0) return undefined
  return settings
}
