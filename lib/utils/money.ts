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

/**
 * Largest remainder allocation; stable input order breaks ties.
 * 比率は整数だけを受け取り、端数は割り算の余りを整数のまま比べる。
 * 小数で割ると、本来は等しい端数に誤差で差がつき、1円を負担する人が入れ替わる。
 */
export function allocateYen(total: number, weights: readonly (number | bigint)[]): number[] {
  if (
    !Number.isSafeInteger(total) ||
    total < 0 ||
    weights.length === 0 ||
    weights.some(w => (typeof w === "number" && !Number.isSafeInteger(w)) || w < 0)
  ) {
    throw new Error("配分する金額・人数・比率が不正です")
  }
  const ratios = weights.map(w => BigInt(w))
  const sum = ratios.reduce((a, b) => a + b, BigInt(0))
  if (sum === BigInt(0)) throw new Error("配分比率を設定してください")
  const products = ratios.map(ratio => BigInt(total) * ratio)
  const amounts = products.map(product => Number(product / sum))
  const remainder = total - amounts.reduce((a, b) => a + b, 0)
  const order = products
    .map((product, i) => ({ i, rest: product % sum }))
    .sort((a, b) => (a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1))
  for (const { i } of order.slice(0, remainder)) amounts[i] += 1
  return amounts
}
