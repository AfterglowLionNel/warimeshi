import { describe, expect, it } from "vitest"
import {
  describeAdjustment,
  isSameSplit,
  keepValidAdjustment,
  readPaidAmounts,
} from "@/components/group/checkout/draft-rules"
import type { SettleBody } from "@/lib/services/settlement"
import type { FunAdjustment } from "@/lib/utils/bill-adjustments"

const people = (...ids: string[]) => ids.map(id => ({ id, display_name: id + "さん" }))
const none = { type: "none" }

describe("what each payer paid", () => {
  it("adds up the entered amounts and leaves out empty and zero ones", () => {
    const paid = readPaidAmounts(people("a", "b", "c", "d"), { a: "5000", b: "3000", c: "0" }, 8800)
    expect(paid).toEqual({
      entries: [
        { memberId: "a", amount: 5000 },
        { memberId: "b", amount: 3000 },
      ],
      total: 8000,
      remaining: 800,
      invalid: false,
      complete: false,
    })
  })

  it("is complete only when valid amounts add up to the bill", () => {
    const isComplete = (amounts: Record<string, string>, total: number) =>
      readPaidAmounts(people("a", "b", "c"), amounts, total).complete
    expect(isComplete({ a: "5000", b: "3800" }, 8800)).toBe(true)
    expect(isComplete({ a: "5000", b: "3801" }, 8800)).toBe(false)
    expect(isComplete({ a: "5000", b: "3800", c: "x" }, 8800)).toBe(false)
    expect(isComplete({}, 0)).toBe(false)
  })

  it("reports a negative remainder when the payers entered too much", () => {
    expect(readPaidAmounts(people("a"), { a: "900" }, 800).remaining).toBe(-100)
  })

  it.each(["abc", "-1", "1.5", "99999999999999999999"])("rejects %s", value => {
    const paid = readPaidAmounts(people("a", "b"), { a: value, b: "100" }, 100)
    expect(paid.invalid).toBe(true)
    expect(paid.entries).toEqual([{ memberId: "b", amount: 100 }])
  })

  it("ignores an amount left by a member who has gone", () => {
    expect(readPaidAmounts(people("a"), { a: "100", gone: "x" }, 100).invalid).toBe(false)
  })
})

describe("whether a saved settlement is the split being edited", () => {
  const draft: Partial<SettleBody> = {
    payerId: "a",
    splitMode: "weighted",
    memberWeights: { b: "less", c: "more" },
    exemptMemberId: "d",
    funAdjustment: { type: "lucky_discount", targetMemberId: "b", amount: 500 },
    payers: [
      { memberId: "a", amount: 5000 },
      { memberId: "b", amount: 3000 },
    ],
  }

  it("recognizes the saved copy, which has more fields in another order", () => {
    const saved = {
      snapshot: "x",
      totalAmount: 8000,
      payers: [
        { amount: 3000, memberId: "b" },
        { amount: 5000, memberId: "a" },
      ],
      funAdjustment: { amount: 500, targetMemberId: "b", type: "lucky_discount" },
      memberWeights: { c: "more", b: "less" },
      exemptMemberId: "d",
      splitMode: "weighted",
      payerId: "a",
    } satisfies Partial<SettleBody> & Record<string, unknown>
    expect(isSameSplit(saved, draft)).toBe(true)
  })

  it.each<[string, Partial<SettleBody>]>([
    ["a weight", { memberWeights: { b: "less", c: "less" } }],
    ["the exempt member", { exemptMemberId: null }],
    ["the adjustment", { funAdjustment: { ...draft.funAdjustment!, type: "organizer_bonus" } }],
    ["its member", { funAdjustment: { ...draft.funAdjustment!, targetMemberId: "c" } }],
    ["its amount", { funAdjustment: { ...draft.funAdjustment!, amount: 300 } }],
    [
      "an amount paid",
      {
        payers: [
          { memberId: "a", amount: 4000 },
          { memberId: "b", amount: 4000 },
        ],
      },
    ],
    [
      "a payer",
      {
        payers: [
          { memberId: "a", amount: 5000 },
          { memberId: "c", amount: 3000 },
        ],
      },
    ],
  ])("notices a change of %s", (_, change) => {
    expect(isSameSplit({ ...draft, ...change }, draft)).toBe(false)
  })

  it("compares a single payer without the amount, which the draft does not send", () => {
    const saved = (memberId: string) => ({
      payerId: memberId,
      payers: [{ memberId, amount: 8000 }],
    })
    expect(isSameSplit(saved("a"), { payerId: "a" })).toBe(true)
    expect(isSameSplit(saved("b"), { payerId: "a" })).toBe(false)
  })

  it("tells the modes apart, and ignores weights left over in an equal split", () => {
    const equal: Partial<SettleBody> = { payerId: "a", splitMode: "equal" }
    expect(isSameSplit({ ...equal, memberWeights: { b: "less" } }, equal)).toBe(true)
    expect(isSameSplit({ ...equal, splitMode: "weighted" }, equal)).toBe(false)
  })

  it("reads the fields an older settlement lacks as their defaults", () => {
    const defaults: Partial<SettleBody> = {
      payerId: "a",
      splitMode: "equal",
      memberWeights: {},
      exemptMemberId: null,
      funAdjustment: { type: "none" },
    }
    expect(isSameSplit({ payerId: "a" }, defaults)).toBe(true)
    expect(isSameSplit({}, defaults)).toBe(false)
  })
})

describe("an adjustment after the members change", () => {
  const keep = (
    adjustment: FunAdjustment,
    members: string[],
    exemptMemberId: string | null = null,
    mainPayer: string | undefined = "a",
  ) => keepValidAdjustment(adjustment, { members: people(...members), exemptMemberId, mainPayer })

  it("returns the same object while it still applies", () => {
    const discount: FunAdjustment = { type: "lucky_discount", targetMemberId: "b", amount: 500 }
    expect(keep(discount, ["a", "b"])).toBe(discount)
  })

  it("drops a draw that has fewer than two members left to draw from", () => {
    const discount: FunAdjustment = { type: "lucky_discount", targetMemberId: "b", amount: 500 }
    expect(keep(discount, ["a", "b"], "a")).toEqual(none)
    expect(keep({ type: "remainder_roulette", targetMemberId: "b" }, ["b"])).toEqual(none)
  })

  it("keeps one member paying for everyone when only that member is left", () => {
    const everything: FunAdjustment = { type: "full_burden_roulette", targetMemberId: "b" }
    expect(keep(everything, ["a", "b"], "a")).toBe(everything)
  })

  it("drops a result when the chosen member leaves or becomes exempt", () => {
    const remainder: FunAdjustment = { type: "remainder_roulette", targetMemberId: "c" }
    expect(keep(remainder, ["a", "b"])).toEqual(none)
    expect(keep(remainder, ["a", "b", "c"], "c")).toEqual(none)
  })

  it("moves the payer's discount to the new payer", () => {
    const bonus: FunAdjustment = { type: "organizer_bonus", targetMemberId: "a", amount: 300 }
    expect(keep(bonus, ["a", "b"], null, "b")).toEqual({ ...bonus, targetMemberId: "b" })
  })

  it("drops the payer's discount when the payer becomes exempt", () => {
    const bonus: FunAdjustment = { type: "organizer_bonus", targetMemberId: "a", amount: 500 }
    expect(keep(bonus, ["a", "b", "c"], "a")).toEqual(none)
  })
})

describe("the sentence for an adjustment", () => {
  it.each([
    ["remainder_roulette", "aさん が100円未満の端数を担当"],
    ["full_burden_roulette", "aさん が全額担当"],
    ["lucky_discount", "aさんが最大500円引き"],
    ["organizer_bonus", "aさんが最大500円引き"],
  ] as const)("%s", (type, text) => {
    expect(describeAdjustment({ type, targetMemberId: "a" }, people("a", "b"))).toBe(text)
  })

  it("is empty without an adjustment or its member", () => {
    expect(describeAdjustment({ type: "none" }, people("a"))).toBeNull()
    expect(
      describeAdjustment({ type: "lucky_discount", targetMemberId: "gone" }, people("a")),
    ).toBeNull()
  })
})
