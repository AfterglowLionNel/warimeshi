import { describe, expect, it } from "vitest"
import { allocateYen, orderTotal } from "@/lib/utils/money"

describe("integer yen", () => {
  it("rejects decimals and products outside the order limit before persistence", () => {
    expect(orderTotal(1200, 3)).toBe(3600)
    expect(orderTotal(10_000_000, 10)).toBe(100_000_000)
    for (const [price, quantity] of [[1.5,1],[1,0],[1,1.5],[-1,1],[10_000_000,10_000]]) {
      expect(() => orderTotal(price, quantity)).toThrow()
    }
  })
  it("conserves small totals without negative shares", () => {
    for (let total = 0; total <= 30; total++) {
      for (let people = 1; people <= 10; people++) {
        const amounts = allocateYen(total, Array(people).fill(1))
        expect(amounts.every(a => Number.isInteger(a) && a >= 0)).toBe(true)
        expect(amounts.reduce((a,b) => a+b, 0)).toBe(total)
        expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1)
      }
    }
  })
  it("allocates taxi rounding and unequal weights reproducibly", () => {
    expect(allocateYen(3200,[1,1,1])).toEqual([1067,1067,1066])
    expect(allocateYen(6000,[1.5,1,.5])).toEqual([3000,2000,1000])
    expect(allocateYen(100,[0,1,2])).toEqual([0,33,67])
  })
})
