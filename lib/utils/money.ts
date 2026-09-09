/** Integer-yen limits shared by validation and allocation. */
export const MAX_ORDER_TOTAL = 100_000_000
export const MAX_PAYMENT_AMOUNT = 2_147_483_647

export function orderTotal(unitPrice: number, quantity: number): number {
  if (!Number.isInteger(unitPrice) || unitPrice < 0 || unitPrice > 10_000_000) {
    throw new RangeError("単価は0〜10,000,000円の整数で入力してください")
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10_000) {
    throw new RangeError("数量は1〜10,000の整数で入力してください")
  }
  const total = unitPrice * quantity
  if (total > MAX_ORDER_TOTAL) throw new RangeError("1品の合計は100,000,000円以下にしてください")
  return total
}

/** Largest remainder allocation; stable input order breaks ties. */
export function allocateYen(total: number, weights: readonly number[]): number[] {
  if (!Number.isSafeInteger(total) || total < 0 || weights.length === 0 ||
      weights.some(w => !Number.isFinite(w) || w < 0)) {
    throw new Error("配分する金額・人数・比率が不正です")
  }
  const sum = weights.reduce((a, b) => a + b, 0)
  if (!Number.isFinite(sum) || sum <= 0) throw new Error("配分比率を設定してください")
  const raw = weights.map(w => total * (w / sum))
  const amounts = raw.map(Math.floor)
  const remainder = total - amounts.reduce((a, b) => a + b, 0)
  const order = raw.map((v, i) => ({ i, fraction: v - amounts[i] }))
    .sort((a, b) => b.fraction - a.fraction || a.i - b.i)
  for (let n = 0; n < remainder; n++) amounts[order[n % order.length].i] += 1
  return amounts
}
