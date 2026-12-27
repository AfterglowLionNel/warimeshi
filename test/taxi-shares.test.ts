import { describe, it, expect } from "vitest"
import { allocateTaxiCohorts } from "@/lib/utils/taxi-shares"

describe("taxi cohort allocation", () => {
  it("splits 3200 between three people without inventing a yen", () => {
    expect(allocateTaxiCohorts(3200, [{ count: 3, weight: 1 }])).toEqual([
      { amount: 1066, count: 3, extraYenCount: 2, totalAmount: 3200 },
    ])
  })
  it("preserves the fare for multiple drop-off cohorts including small bills", () => {
    for (let fare = 1; fare <= 3210; fare += 7) {
      const cohorts = allocateTaxiCohorts(fare, [
        { count: 3, weight: 1 },
        { count: 2, weight: 4 },
        { count: 5, weight: 7 },
      ])
      expect(cohorts.reduce((sum, c) => sum + c.totalAmount, 0)).toBe(fare)
      for (const c of cohorts) {
        expect(c.amount).toBeGreaterThanOrEqual(0)
        expect(c.amount * c.count + c.extraYenCount).toBe(c.totalAmount)
      }
    }
  })
})
