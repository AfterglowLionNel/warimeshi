import { z } from "zod"
import { allocateYen, MAX_ORDER_TOTAL, MAX_PAYMENT_AMOUNT } from "./money"

const taxFields = {
  taxMode: z.enum(["included", "excluded"]),
  taxRate: z.union([z.literal(8), z.literal(10)]),
}
const price = z.number().int().min(0).max(10_000_000)
export const billingSettingsSchema = z
  .object({
    ...taxFields,
    coverUnitPrice: price,
    chargeUnitPrice: price.default(0),
  })
  .strict()

// Preserve the key order used to sign receipts issued before per-member prices.
const legacySchema = z
  .object({
    ...taxFields,
    coverCount: z.number().int().min(0).max(10000),
    coverUnitPrice: price,
  })
  .strict()
  .refine(v => v.coverCount * v.coverUnitPrice <= MAX_ORDER_TOTAL)

export type BillingSettings = z.infer<typeof billingSettingsSchema>
export type StoredBillingSettings = BillingSettings | z.infer<typeof legacySchema>
export const DEFAULT_BILLING: BillingSettings = {
  taxMode: "included",
  taxRate: 10,
  coverUnitPrice: 0,
  chargeUnitPrice: 0,
}

export function billingSettings(value?: StoredBillingSettings | null): BillingSettings {
  if (value == null) return { ...DEFAULT_BILLING }
  if ("coverCount" in value) {
    const { coverCount, coverUnitPrice, ...tax } = legacySchema.parse(value)
    return { ...tax, coverUnitPrice: coverCount ? coverUnitPrice : 0, chargeUnitPrice: 0 }
  }
  return billingSettingsSchema.parse(value)
}

export function calculateBill(
  orderSubtotal: number,
  value?: StoredBillingSettings | null,
  memberCount?: number,
) {
  const settings = billingSettings(value)
  if (!Number.isSafeInteger(orderSubtotal) || orderSubtotal < 0)
    throw new RangeError("注文の合計が不正です")
  // A fixed count is only meaningful when reading a historical receipt without a live roster.
  const count =
    memberCount ??
    (value && "coverCount" in value
      ? value.coverCount
      : settings.coverUnitPrice || settings.chargeUnitPrice
        ? NaN
        : 0)
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError("参加人数を確認してください")
  const coverCount = settings.coverUnitPrice ? count : 0
  const chargeCount = settings.chargeUnitPrice ? count : 0
  const coverSubtotal = coverCount * settings.coverUnitPrice
  const chargeSubtotal = chargeCount * settings.chargeUnitPrice
  if (coverSubtotal > MAX_ORDER_TOTAL || chargeSubtotal > MAX_ORDER_TOTAL) {
    throw new RangeError("お通しとテーブルチャージはそれぞれ合計1億円以下にしてください")
  }
  const fees = coverSubtotal + chargeSubtotal
  const subtotal = orderSubtotal + fees
  if (!Number.isSafeInteger(subtotal) || subtotal > MAX_PAYMENT_AMOUNT)
    throw new RangeError("会計の合計額が対応範囲を超えています")
  const taxAmount =
    settings.taxMode === "excluded" ? Math.floor((subtotal * settings.taxRate) / 100) : 0
  const totalAmount = subtotal + taxAmount
  if (totalAmount > MAX_PAYMENT_AMOUNT) throw new RangeError("税込合計額が対応範囲を超えています")
  const [orderTax, feeTax] = subtotal ? allocateYen(taxAmount, [orderSubtotal, fees]) : [0, 0]
  const [coverTax, chargeTax] = fees ? allocateYen(feeTax, [coverSubtotal, chargeSubtotal]) : [0, 0]
  return {
    ...settings,
    orderSubtotal,
    coverCount,
    coverSubtotal,
    chargeCount,
    chargeSubtotal,
    taxAmount,
    totalAmount,
    orderGross: orderSubtotal + orderTax,
    coverGross: coverSubtotal + coverTax,
    chargeGross: chargeSubtotal + chargeTax,
  }
}

export type Bill = ReturnType<typeof calculateBill>
type Fees = Pick<
  Bill,
  | "coverCount"
  | "coverUnitPrice"
  | "coverSubtotal"
  | "chargeCount"
  | "chargeUnitPrice"
  | "chargeSubtotal"
>

// Old saved bills have no charge fields. Do not backfill or rewrite the saved amounts.
export function feeLines(bill: Fees) {
  return [
    {
      name: "お通し",
      count: bill.coverCount,
      unitPrice: bill.coverUnitPrice,
      subtotal: bill.coverSubtotal,
    },
    {
      name: "テーブルチャージ",
      count: bill.chargeCount,
      unitPrice: bill.chargeUnitPrice,
      subtotal: bill.chargeSubtotal,
    },
  ].filter(line => line.subtotal > 0)
}

export function splitBill(bill: Bill, weights: readonly number[], mode: "equal" | "weighted") {
  const everyone = weights.map(() => 1)
  if (mode === "equal") return allocateYen(bill.totalAmount, everyone)
  const food = allocateYen(bill.orderGross, weights)
  const fees = allocateYen(bill.coverGross + (bill.chargeGross ?? 0), everyone)
  return food.map((value, index) => value + fees[index])
}

export function billingSnapshot(value?: StoredBillingSettings | null) {
  const settings = billingSettings(value)
  if (settings.taxMode === "included" && !settings.coverUnitPrice && !settings.chargeUnitPrice)
    return undefined
  return value && "coverCount" in value ? legacySchema.parse(value) : settings
}
