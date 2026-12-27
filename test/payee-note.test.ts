import { describe, expect, it } from "vitest"
import { payeeNoteParts } from "@/lib/utils/payee-note"
import { formatSettlement, formatSettlementSummary } from "@/lib/utils/format-settlement"

describe("payee note", () => {
  it("links only https PayPay URLs and leaves everything else as text", () => {
    expect(payeeNoteParts("  ")).toEqual([])
    expect(payeeNoteParts("PayPay ID: kanji123")).toEqual([{ text: "PayPay ID: kanji123" }])
    expect(payeeNoteParts("PayPay https://pay.paypay.ne.jp/abc123 まで")).toEqual([
      { text: "PayPay " },
      { text: "https://pay.paypay.ne.jp/abc123", href: "https://pay.paypay.ne.jp/abc123" },
      { text: " まで" },
    ])
    for (const unsafe of [
      "https://pay.paypay.ne.jp.evil.example/x",
      "http://pay.paypay.ne.jp/x",
      "https://evil.example/pay.paypay.ne.jp",
      "javascript:alert(1)",
      "https://user:pw@pay.paypay.ne.jp/x",
    ]) {
      expect(payeeNoteParts(`送金 ${unsafe}`).some(part => part.href)).toBe(false)
    }
  })
  it("puts the payee note and the record link into both share texts", () => {
    const summaries = [
      { memberName: "幹事", amount: 880, isPayer: true },
      { memberName: "参加者", amount: 880, isPayer: false },
    ]
    const options = {
      totalAmount: 1760,
      eventDate: "2026-11-27",
      payerName: "幹事",
      memberSummaries: summaries,
      payeeNote: "PayPay: kanji",
      recordUrl: "https://warimeshi.com/record/abc",
    }
    const full = formatSettlement(
      "食事会",
      880,
      [{ memberName: "参加者", amount: 880, isPaid: false }],
      options,
    )
    expect(full).toContain("受け取り先: PayPay: kanji")
    expect(full).toContain("注文と金額の記録: https://warimeshi.com/record/abc")
    const short = formatSettlementSummary("食事会", options)
    expect(short.split("\n")).toEqual([
      "【食事会】割り勘",
      "2026/11/27(金)",
      "合計 ¥1,760",
      "",
      "幹事 ¥880（会計した人）",
      "参加者 ¥880",
      "",
      "幹事 さんに送ってください",
      "受け取り先: PayPay: kanji",
      "",
      "注文の内訳はこちら",
      "https://warimeshi.com/record/abc",
    ])
    expect(
      formatSettlementSummary("食事会", { totalAmount: 1760, memberSummaries: summaries }),
    ).not.toContain("受け取り先")
  })
})
