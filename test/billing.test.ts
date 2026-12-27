import { describe, expect, it } from "vitest"
import { createHash } from "node:crypto"
import {
  billingSettingsSchema,
  calculateBill,
  DEFAULT_BILLING,
  splitBill,
} from "@/lib/utils/billing"
import { matchesSettlementSnapshot, settlementSnapshot } from "@/lib/utils/settlement-snapshot"
import { formatSettlement } from "@/lib/utils/format-settlement"

describe("table billing", () => {
  it("preserves legacy inclusive totals", () => {
    expect(calculateBill(3200).totalAmount).toBe(3200)
    expect(calculateBill(3200).taxAmount).toBe(0)
  })
  it("taxes the whole subtotal once rather than rounding each order", () => {
    const bill = calculateBill(99 * 3, { ...DEFAULT_BILLING, taxMode: "excluded" })
    expect(bill.taxAmount).toBe(29)
    expect(bill.totalAmount).toBe(326)
  })
  it("uses eight percent including the cover charge", () => {
    const bill = calculateBill(
      1000,
      { taxMode: "excluded", taxRate: 8, chargeUnitPrice: 0, coverUnitPrice: 300 },
      3,
    )
    expect(bill).toMatchObject({
      taxAmount: 152,
      totalAmount: 2052,
      orderGross: 1080,
      coverGross: 972,
    })
  })
  it("splits cover charges equally even with different food weights", () => {
    const bill = calculateBill(
      1000,
      { ...DEFAULT_BILLING, taxMode: "excluded", chargeUnitPrice: 300, coverUnitPrice: 300 },
      2,
    )
    expect(splitBill(bill, [1, 3], "weighted")).toEqual([935, 1485])
    expect(splitBill(bill, [1, 3], "equal")).toEqual([1210, 1210])
  })
  it("charges every member once, including people who join after the first order", () => {
    const settings = { ...DEFAULT_BILLING, coverUnitPrice: 330, chargeUnitPrice: 200 }
    const initial = calculateBill(1000, settings, 2)
    expect(initial).toMatchObject({
      coverCount: 2,
      coverSubtotal: 660,
      chargeCount: 2,
      chargeSubtotal: 400,
      totalAmount: 2060,
    })
    const later = calculateBill(1000, settings, 3)
    expect(later).toMatchObject({
      coverCount: 3,
      coverSubtotal: 990,
      chargeCount: 3,
      chargeSubtotal: 600,
      totalAmount: 2590,
    })
    expect(splitBill(later, [1, 1, 0], "weighted")).toEqual([1030, 1030, 530])
    expect(calculateBill(1000, settings, 2)).toEqual(initial)
    expect(() => calculateBill(0, settings)).toThrow()
    expect(billingSettingsSchema.safeParse({ ...settings, coverCount: 9 }).success).toBe(false)
  })
  it("supports just a table charge, no orders, and both kinds of fee under one tax calculation", () => {
    const bill = calculateBill(0, { ...DEFAULT_BILLING, chargeUnitPrice: 500 }, 3)
    expect(splitBill(bill, [1, 2, 3], "weighted")).toEqual([500, 500, 500])
    expect(bill.coverCount).toBe(0)
    expect(
      calculateBill(
        4,
        { ...DEFAULT_BILLING, taxMode: "excluded", coverUnitPrice: 1, chargeUnitPrice: 2 },
        2,
      ),
    ).toMatchObject({ taxAmount: 1, totalAmount: 11 })
  })
  it("reads previous fixed bills without changing their receipt hashes and uses participants for live totals", () => {
    const billing = {
      taxMode: "included" as const,
      taxRate: 10 as const,
      coverCount: 2,
      coverUnitPrice: 500,
    }
    expect(calculateBill(0, billing).totalAmount).toBe(1000)
    expect(calculateBill(0, billing, 3).totalAmount).toBe(1500)
    expect(calculateBill(0, { ...billing, coverCount: 0 }, 3).totalAmount).toBe(0)
    const previous = createHash("sha256")
      .update(JSON.stringify({ members: [], orders: [], billing }))
      .digest("hex")
    expect(matchesSettlementSnapshot(previous, [], [], billing)).toBe(true)
  })
  it("preserves integer totals across rates, rounding and weights", () => {
    for (const rate of [8, 10] as const)
      for (let subtotal = 0; subtotal < 310; subtotal += 7) {
        const bill = calculateBill(
          subtotal,
          {
            ...DEFAULT_BILLING,
            taxMode: "excluded",
            taxRate: rate,
            chargeUnitPrice: 98,
            coverUnitPrice: 99,
          },
          3,
        )
        for (const mode of ["equal", "weighted"] as const) {
          const amounts = splitBill(bill, [1, 2, 3], mode)
          expect(amounts.every(value => Number.isInteger(value) && value >= 0)).toBe(true)
          expect(amounts.reduce((sum, value) => sum + value, 0)).toBe(bill.totalAmount)
        }
        expect(bill.orderGross + bill.coverGross + bill.chargeGross).toBe(bill.totalAmount)
      }
  })
  it.each([-1, 0.5, NaN, Infinity, 2_147_483_648])("rejects invalid subtotal %s", value => {
    expect(() => calculateBill(value)).toThrow()
  })
  it("rejects overflows after adding tax and excessive cover charges", () => {
    expect(() =>
      calculateBill(2_147_483_647, { ...DEFAULT_BILLING, taxMode: "excluded" }),
    ).toThrow()
    expect(
      billingSettingsSchema.safeParse({
        ...DEFAULT_BILLING,
        coverCount: 10000,
        coverUnitPrice: 10001,
      }).success,
    ).toBe(false)
    expect(billingSettingsSchema.safeParse({ ...DEFAULT_BILLING, taxRate: 5 }).success).toBe(false)
    expect(() => calculateBill(10, DEFAULT_BILLING, -1)).toThrow()
    expect(() =>
      calculateBill(10, { ...DEFAULT_BILLING, coverUnitPrice: 10_000_000 }, 11),
    ).toThrow()
    expect(() =>
      calculateBill(10, { ...DEFAULT_BILLING, chargeUnitPrice: 10_000_000 }, 11),
    ).toThrow()
    expect(() => calculateBill(10, { ...DEFAULT_BILLING, chargeUnitPrice: 1.3 }, 2)).toThrow()
  })
  it("keeps legacy settlement hashes and invalidates changed charges", () => {
    const members = [{ id: "m", displayName: "幹事" }]
    const orders = [{ id: "o", memberId: "m", lineTotal: 500, updatedAt: new Date("2026-01-01") }]
    const legacy = createHash("sha256").update(JSON.stringify({ members, orders })).digest("hex")
    expect(settlementSnapshot(members, orders)).toBe(legacy)
    expect(settlementSnapshot(members, orders, DEFAULT_BILLING)).toBe(legacy)
    expect(
      settlementSnapshot(members, orders, { ...DEFAULT_BILLING, taxMode: "excluded" }),
    ).not.toBe(legacy)
    expect(
      settlementSnapshot(members, orders, { ...DEFAULT_BILLING, chargeUnitPrice: 100 }),
    ).not.toBe(legacy)
  })
  it("accepts a receipt saved before billing was added only while its order revisions and charges still match", () => {
    const members = [{ id: "m", displayName: "幹事" }]
    const orders = [{ id: "o", memberId: "m", lineTotal: 500, updatedAt: new Date("2026-01-01") }]
    const receipt = '{"members":["m"],"orders":[["o","m",500,"2026-01-01T00:00:00.000Z"]]}'
    expect(matchesSettlementSnapshot(receipt, members, orders, DEFAULT_BILLING)).toBe(true)
    expect(
      matchesSettlementSnapshot(receipt, members, orders, {
        ...DEFAULT_BILLING,
        taxMode: "excluded",
      }),
    ).toBe(false)
    expect(matchesSettlementSnapshot(receipt, members, [], DEFAULT_BILLING)).toBe(false)
  })
  it("includes consistent tax and cover breakdown in shared text", () => {
    const bill = calculateBill(
      1000,
      { ...DEFAULT_BILLING, taxMode: "excluded", coverUnitPrice: 300 },
      2,
    )
    const text = formatSettlement("食事会", 880, [], { bill, totalAmount: bill.totalAmount })
    expect(text).toContain("合計: ¥1,760")
    expect(text).toContain("注文小計（税抜）: ¥1,000")
    expect(text).toContain("お通し 2人 × ¥300: ¥600")
    expect(text).toContain("消費税 10％: ¥160")
    const both = calculateBill(
      1000,
      { ...DEFAULT_BILLING, coverUnitPrice: 300, chargeUnitPrice: 200 },
      2,
    )
    expect(formatSettlement("食事会", 1000, [], { bill: both, totalAmount: 2000 })).toContain(
      "テーブルチャージ 2人 × ¥200: ¥400",
    )
  })
  it("says in the breakdown heading when the subtotals exclude tax or the cover charge", () => {
    const breakdowns = [
      {
        memberName: "太郎",
        totalAmount: 1000,
        items: [{ itemName: "ビール", quantity: 2, amount: 1000 }],
      },
    ]
    const excluded = calculateBill(
      1000,
      { ...DEFAULT_BILLING, taxMode: "excluded", coverUnitPrice: 300 },
      2,
    )
    expect(formatSettlement("食事会", 880, [], { bill: excluded, breakdowns })).toContain(
      "食べた内訳（税抜・お通しは別）",
    )
    expect(
      formatSettlement("食事会", 880, [], {
        bill: calculateBill(1000, { ...DEFAULT_BILLING, taxMode: "excluded" }),
        breakdowns,
      }),
    ).toContain("食べた内訳（税抜）")
    expect(
      formatSettlement("食事会", 880, [], {
        bill: calculateBill(1000, { ...DEFAULT_BILLING, coverUnitPrice: 300 }, 1),
        breakdowns,
      }),
    ).toContain("食べた内訳（お通しは別）")
    expect(
      formatSettlement("食事会", 500, [], {
        bill: calculateBill(1000, DEFAULT_BILLING),
        breakdowns,
      }).split("\n"),
    ).toContain("食べた内訳")
  })
})
