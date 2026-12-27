import { allocateYen } from "./money"

export function allocateTaxiCohorts(
  total: number,
  cohorts: { count: number; weight: number | bigint }[],
) {
  if (
    cohorts.some(c => !Number.isInteger(c.count) || c.count < 1 || c.count > 99) ||
    cohorts.reduce((n, c) => n + c.count, 0) > 990
  ) {
    throw new RangeError("人数は1組99人、全体990人以内で入力してください")
  }
  const weights = cohorts.flatMap(c => Array.from({ length: c.count }, () => c.weight))
  const allocated = allocateYen(total, total === 0 ? weights.map(() => 1) : weights)
  let offset = 0
  return cohorts.map(c => {
    const amounts = allocated.slice(offset, offset + c.count)
    offset += c.count
    const amount = Math.min(...amounts)
    return {
      amount,
      count: c.count,
      extraYenCount: amounts.filter(value => value > amount).length,
      totalAmount: amounts.reduce((n, value) => n + value, 0),
    }
  })
}
