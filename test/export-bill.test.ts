import { describe, expect, it } from "vitest"
import { calculateBill } from "@/lib/utils/billing"
import { displayWidth, formatBillExport, type ExportRecord } from "@/lib/utils/export-bill"

const record = (): ExportRecord => ({
  name: "金曜の飲み会",
  eventDate: "2026-11-27",
  bill: calculateBill(4200, {
    taxMode: "excluded",
    taxRate: 10,
    coverCount: 3,
    coverUnitPrice: 300,
  }),
  settlement: "confirmed",
  payerName: "たろう",
  payers: [{ name: "たろう", amount: 5610 }],
  payeeNote: "PayPay: taro",
  adjustments: [],
  members: [
    {
      name: "たろう",
      isPayer: true,
      amount: 1870,
      paid: null,
      orderSubtotal: 1960,
      orders: [
        { itemName: "生ビール", quantity: 2, amount: 1160, sharedWith: null },
        { itemName: "からあげ", quantity: 1, amount: 800, sharedWith: 3 },
      ],
    },
    {
      name: "Hanako",
      isPayer: false,
      amount: 1870,
      paid: true,
      orderSubtotal: 1440,
      orders: [
        { itemName: "ハイボール", quantity: 1, amount: 640, sharedWith: null },
        { itemName: "からあげ", quantity: 1, amount: 800, sharedWith: 3 },
      ],
    },
    {
      name: "じろう",
      isPayer: false,
      amount: 1870,
      paid: false,
      orderSubtotal: 800,
      orders: [{ itemName: "からあげ", quantity: 1, amount: 800, sharedWith: 3 }],
    },
  ],
  transfers: [
    { from: "Hanako", to: "たろう", amount: 1870, isPaid: true },
    { from: "じろう", to: "たろう", amount: 1870, isPaid: false },
  ],
  items: [
    { itemName: "生ビール", unitPrice: 580, quantity: 2, amount: 1160 },
    { itemName: "からあげ", unitPrice: 2400, quantity: 1, amount: 2400 },
    { itemName: "ハイボール", unitPrice: 640, quantity: 1, amount: 640 },
  ],
})

// 「■ 見出し」の次の行から空行までを、表の行として取り出す。
function tableAfter(text: string, title: string) {
  const lines = text.split("\n")
  const start = lines.findIndex(line => line.startsWith(`■ ${title}`))
  expect(start).toBeGreaterThanOrEqual(0)
  const end = lines.findIndex((line, index) => index > start && line === "")
  return lines.slice(start + 1, end < 0 ? undefined : end)
}

describe("displayWidth", () => {
  it("counts full-width characters as two columns", () => {
    expect(displayWidth("abc")).toBe(3)
    expect(displayWidth("生ビール")).toBe(8)
    expect(displayWidth("1,160円")).toBe(7)
    expect(displayWidth("ｶﾗｱｹﾞ")).toBe(5)
    expect(displayWidth("（3人）")).toBe(7)
  })
})

describe("formatBillExport: text", () => {
  it("lines up the columns when Japanese and ASCII names are mixed", () => {
    const text = formatBillExport(record())
    const members = tableAfter(text, "各自の金額")
    // 右端の列が左寄せなので、金額の列（3列目）の右端がそろっていることを確かめる。
    const amountEnds = members
      .filter(line => line.includes("円"))
      .map(line => displayWidth(line.slice(0, line.lastIndexOf("円") + 1)))
    expect(new Set(amountEnds).size).toBe(1)
    const items = tableAfter(text, "注文（品ごと・税抜）")
    expect(new Set(items.map(displayWidth)).size).toBe(1)
    const transfers = tableAfter(text, "送金")
    expect(transfers[0]).toMatch(/^払う人 +受け取る人 +金額 +状態$/)
    expect(transfers[1]).toMatch(/^-+ {2}-+ {2}-+ {2}-+$/)
  })
  it("prints the breakdown, each person's amount and the totals without changing the numbers", () => {
    const text = formatBillExport(record())
    expect(text.split("\n")[0]).toBe("金曜の飲み会  2026/11/27(金)")
    expect(text).toContain("注文（税抜）")
    expect(text).toMatch(/お通し 3人 x 300円 +900円/)
    expect(text).toMatch(/消費税 10% +510円/)
    expect(text).toMatch(/合計 +5,610円/)
    expect(text).toContain("精算: 確定済み")
    expect(text).toContain("店に払った人: たろう")
    expect(text).toContain("受け取り先: PayPay: taro")
    expect(text).toMatch(/たろう +1,960円 +1,870円 +店に払った/)
    expect(text).toMatch(/Hanako +1,440円 +1,870円 +支払い済み/)
    expect(text).toMatch(/じろう +800円 +1,870円 +未払い/)
    expect(text).toMatch(/合計 +4,200円 +5,610円/)
    expect(text).toMatch(/からあげ（3人でシェア） +1 +800円/)
    expect(text).toMatch(/合計 +4 +4,200円/)
  })
  it("leaves out amounts and transfers before the settlement", () => {
    const before = {
      ...record(),
      settlement: "none" as const,
      payerName: null,
      payers: [],
      transfers: [],
      members: record().members.map(m => ({ ...m, isPayer: false, amount: null, paid: null })),
    }
    const text = formatBillExport(before)
    expect(text).toContain("精算: まだ精算していません")
    expect(text).toContain("負担額は、精算すると決まります。")
    expect(text).not.toContain("■ 送金")
    expect(text).not.toContain("店に払った")
  })
  it("includes only the requested sections and keeps the title", () => {
    const text = formatBillExport(record(), { sections: ["orders_by_item"] })
    expect(text.split("\n")[0]).toContain("金曜の飲み会")
    expect(text).toContain("■ 注文（品ごと・税抜）")
    expect(text).not.toContain("■ 合計")
    expect(text).not.toContain("■ 各自の金額")
    expect(text).not.toContain("■ 注文（人ごと")
  })
  it("keeps a user-entered name on one line and cannot close a code block", () => {
    const odd = record()
    odd.members[0].name = "た\nろ\tう```"
    odd.members[0].orders[0].itemName = "と".repeat(60)
    const text = formatBillExport(odd)
    expect(text).not.toContain("`")
    expect(text).toContain("た ろ う'''")
    expect(text.split("\n").every(line => displayWidth(line) < 120)).toBe(true)
    expect(text).toContain("と".repeat(19) + "..")
  })
})

describe("formatBillExport: markdown", () => {
  it("writes tables with right-aligned amounts", () => {
    const text = formatBillExport(record(), { format: "markdown" })
    expect(text.split("\n")[0]).toBe("# 金曜の飲み会")
    expect(text).toContain("## 各自の金額")
    expect(text).toContain("| 名前 | 注文（税抜） | 負担額 | 状態 |")
    expect(text).toContain("| --- | ---: | ---: | --- |")
    expect(text).toContain("| Hanako | 1,440円 | 1,870円 | 支払い済み |")
    expect(text).toContain("### たろう（小計 1,960円）")
    expect(text).toContain("| からあげ（3人でシェア） | 1 | 800円 |")
    expect(text).toContain("- 精算: 確定済み")
  })
  it("escapes characters that would break a table or add a link", () => {
    const odd = record()
    odd.members[1].name = "A|B [x](http://example.invalid)"
    const text = formatBillExport(odd, { format: "markdown", sections: ["members"] })
    expect(text).toContain("A\\|B \\[x\\](http://example.invalid)")
    expect(
      text
        .split("\n")
        .filter(line => line.startsWith("|"))
        .every(line => line.replace(/\\\|/g, "").split("|").length === 6),
    ).toBe(true)
  })
})
