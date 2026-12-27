import { describe, expect, it } from "vitest"
import { quickSplit, type Participant } from "@/lib/utils/quick-split"
import { CALC_AMOUNT_MAX } from "@/lib/utils/calc-input"
import { FUN_ADJUSTMENT_TYPES } from "@/lib/utils/bill-adjustments"

const plain: Participant = { name: "", weight: "normal" }
const people = (count: number) => Array.from({ length: count }, () => plain)

describe("quick split", () => {
  it("copies the exact number of people per amount", () => {
    const share = quickSplit(3200, people(3), false)
    expect(share.text).toBe("合計3,200円（3人）\n1,067円 × 2人\n1,066円 × 1人")
    expect(share.groups).toEqual([
      { amount: 1067, count: 2 },
      { amount: 1066, count: 1 },
    ])
  })

  it("uses the real discount and leaves a solo bill unchanged", () => {
    const event = { type: "lucky_discount" as const, targetMemberId: "0", amount: 500 }
    const split = quickSplit(100, people(2), false, event)
    expect(split.note).toBe("1人目は50円引き")
    expect(split.rows.map(r => r.amount)).toEqual([0, 100])
    expect(quickSplit(100, people(1), false, event).rows[0].amount).toBe(100)
    expect(
      quickSplit(100, people(1), false, { type: "full_burden_roulette", targetMemberId: "2" })
        .rows[0].amount,
    ).toBe(100)
  })

  it("keeps names and ratios", () => {
    const result = quickSplit(
      300,
      [
        { name: "あおい", weight: "more" },
        { name: "はる", weight: "less" },
      ],
      true,
    )
    expect(result.rows.map(row => row.amount)).toEqual([225, 75])
    expect(result.text).toContain("あおい　225円")
  })

  it.each(FUN_ADJUSTMENT_TYPES)("conserves yen for %s", type => {
    for (let n = 1; n <= 30; n++)
      for (const total of [0, 1, 100, 34567, CALC_AMOUNT_MAX]) {
        const input = people(n).map((p, i) => ({
          ...p,
          weight: (["less", "normal", "more"] as const)[i % 3],
        }))
        const { rows } = quickSplit(total, input, true, {
          type,
          targetMemberId: String(n - 1),
          amount: 500,
        })
        expect(rows.every(r => r.amount >= 0 && Number.isSafeInteger(r.amount))).toBe(true)
        expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(total)
      }
  })
})
