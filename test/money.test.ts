import { describe, expect, it } from "vitest"
import { allocateYen, orderTotal } from "@/lib/utils/money"

describe("integer yen", () => {
  it("rejects decimals and products outside the order limit before persistence", () => {
    expect(orderTotal(1200, 3)).toBe(3600)
    expect(orderTotal(10_000_000, 10)).toBe(100_000_000)
    for (const [price, quantity] of [
      [1.5, 1],
      [1, 0],
      [1, 1.5],
      [-1, 1],
      [10_000_000, 10_000],
    ]) {
      expect(() => orderTotal(price, quantity)).toThrow()
    }
  })
  it("conserves small totals without negative shares", () => {
    for (let total = 0; total <= 30; total++) {
      for (let people = 1; people <= 10; people++) {
        const amounts = allocateYen(total, Array(people).fill(1))
        expect(amounts.every(a => Number.isInteger(a) && a >= 0)).toBe(true)
        expect(amounts.reduce((a, b) => a + b, 0)).toBe(total)
        expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1)
      }
    }
  })
  it("allocates taxi rounding and unequal weights reproducibly", () => {
    expect(allocateYen(3200, [1, 1, 1])).toEqual([1067, 1067, 1066])
    expect(allocateYen(6000, [3, 2, 1])).toEqual([3000, 2000, 1000])
    expect(allocateYen(100, [0, 1, 2])).toEqual([0, 33, 67])
  })
  it("gives the extra yen in input order when the fractions are equal", () => {
    // 55 x 3/22 = 7.5 and 55 x 1/22 = 2.5: every fraction is one half.
    expect(allocateYen(55, [3, 3, 3, 3, 3, 3, 3, 1])).toEqual([8, 8, 8, 8, 7, 7, 7, 2])
    expect(allocateYen(55, [1, 3, 3, 3, 3, 3, 3, 3])).toEqual([3, 8, 8, 8, 7, 7, 7, 7])
  })
  it("matches the largest remainder rule for every small bill and up to 14 people", () => {
    const patterns = [
      [1, 2, 3],
      [3, 2, 1],
      [3, 1],
      [1, 3, 3],
      [2, 2, 3, 1, 1],
      [3, 3, 3, 3, 3, 3, 3, 1],
    ]
    for (let people = 2; people <= 14; people++)
      for (const pattern of patterns) {
        const weights = Array.from({ length: people }, (_, i) => pattern[i % pattern.length])
        const sum = weights.reduce((a, b) => a + b, 0)
        for (let total = 0; total <= 1500; total++) {
          // Integers below 2^53, so % is exact here.
          const rest = weights.map(w => (total * w) % sum)
          const floor = weights.map((w, i) => (total * w - rest[i]) / sum)
          const extra = total - floor.reduce((a, b) => a + b, 0)
          const winners = new Set(
            weights
              .map((_, i) => i)
              .sort((a, b) => rest[b] - rest[a] || a - b)
              .slice(0, extra),
          )
          const amounts = allocateYen(total, weights)
          if (amounts.some((amount, i) => amount !== floor[i] + (winners.has(i) ? 1 : 0))) {
            throw new Error(`${total} yen by ${weights}: ${amounts}`)
          }
        }
      }
  })
  it("splits tax between orders and cover charges exactly", () => {
    // 8% of 1,936 yen is 154. 154 x 836/1936 = 66.5 and 154 x 1100/1936 = 87.5.
    expect(allocateYen(154, [836, 1100])).toEqual([67, 87])
  })
  it("stays exact when total x ratio exceeds the safe integer range", () => {
    expect(allocateYen(2_000_000_001, [1_000_000_000, 1_000_000_001])).toEqual([
      1_000_000_000, 1_000_000_001,
    ])
    expect(allocateYen(3, [BigInt(2 ** 80), BigInt(2 ** 81)])).toEqual([1, 2])
  })
  it("rejects ratios that are not whole numbers", () => {
    for (const weights of [
      [0.5, 1, 1.5],
      [NaN, 1],
      [Infinity, 1],
      [-1, 2],
      [2 ** 53, 1],
      [BigInt(-1), 2],
      [0, 0],
      [],
    ]) {
      expect(() => allocateYen(100, weights)).toThrow()
    }
  })
})
