import { describe, expect, it } from "vitest"
import { applyFunAdjustment, applyMemberExemption } from "@/lib/utils/bill-adjustments"

describe("moving one member's share to the others", () => {
  it("gives the extra yen to the earlier members when an exempt share does not divide evenly", () => {
    const amounts = { a: 1000, b: 1000, c: 1000, d: 1000 }
    applyMemberExemption(amounts, ["a", "b", "c", "d"], "b")
    expect(amounts).toEqual({ a: 1334, b: 0, c: 1333, d: 1333 })
  })

  it("spreads a discount in the same order and skips the exempt member", () => {
    const amounts = { a: 1000, b: 0, c: 1000, d: 1000, e: 1000 }
    const discount = { type: "lucky_discount", targetMemberId: "c", amount: 500 } as const
    applyFunAdjustment(amounts, ["a", "b", "c", "d", "e"], discount, "b")
    expect(amounts).toEqual({ a: 1167, b: 0, c: 500, d: 1167, e: 1166 })
  })
})
