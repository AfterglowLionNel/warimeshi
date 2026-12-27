import { describe, expect, it } from "vitest"
import { writeFileSync } from "node:fs"
import { DEFAULT_BILLING, calculateBill } from "@/lib/utils/billing"
import type { BillRecord } from "@/lib/services/record"
import {
  billListCard,
  groupBindCard,
  inviteMessages,
  linkCard,
  moreCard,
  noBillCard,
  ordersCard,
  settlementCard,
  welcomeCard,
} from "@/lib/line/messages"

// LINE のカード（Flex Message）の上限: 1つのバブルは 30KB まで、ボタンの文字は 20 文字まで、代替テキストは 400 文字まで。
// LINE_CARD_SAMPLES にファイル名を渡すと、見本の JSON を書き出す（Flex Message Simulator での確認用）。

const T = "11111111-1111-4111-8111-111111111111"
const P = "22222222-2222-4222-8222-222222222222"
const links = {
  order: "https://liff.line.me/1234-abcd?to=%40order",
  web: "https://warimeshi.com/group/table/x",
  settleWeb: "https://warimeshi.com/group/table/x#checkout",
}

function record(memberCount: number): BillRecord {
  const names = [
    "田中",
    "佐藤",
    "鈴木",
    "高橋",
    "伊藤",
    "渡辺",
    "山本",
    "中村",
    "小林",
    "加藤",
    "吉田",
    "山田",
    "佐々木",
    "山口",
    "松本",
    "井上",
    "木村",
    "林",
    "清水",
    "山崎",
  ]
  const members = Array.from({ length: memberCount }, (_, i) => ({
    name: names[i % names.length],
    isPayer: i === 0,
    amount: null,
    paid: null,
    orderSubtotal: 1650 + i * 100,
    orders: [
      { itemName: "生ビール", quantity: 3, amount: 1650, sharedWith: null },
      { itemName: "唐揚げ", quantity: 1, amount: 150, sharedWith: 4 },
      { itemName: "枝豆", quantity: 1, amount: 400, sharedWith: null },
    ],
  }))
  const subtotal = members.reduce((s, m) => s + m.orderSubtotal, 0)
  return {
    name: "金曜の飲み会",
    eventDate: "2026-12-11",
    bill: calculateBill(subtotal, { ...DEFAULT_BILLING, coverUnitPrice: 300 }, memberCount),
    settlement: "none",
    payerName: null,
    payers: [],
    payeeNote: null,
    adjustments: [],
    members,
    transfers: [],
    items: [],
  }
}

function samples() {
  const now = new Date("2026-12-11T11:15:00Z")
  return {
    orders: ordersCard(T, record(4), links, now),
    ordersGroup: ordersCard(T, record(4), links, now, { group: true }),
    ordersLarge: ordersCard(T, record(20), links, now),
    settlement: settlementCard(
      T,
      "金曜の飲み会",
      {
        status: "confirmed",
        payers: [{ name: "田中", amount: 12400 }],
        payeeNote: "PayPay: tanaka-pay",
        totalAmount: 12400,
        transfers: [
          { paymentId: P, from: "佐藤", to: "田中", amount: 3100, isPaid: true, canToggle: true },
          { paymentId: P, from: "鈴木", to: "田中", amount: 3100, isPaid: false, canToggle: true },
          { paymentId: P, from: "高橋", to: "田中", amount: 3100, isPaid: false, canToggle: false },
        ],
      },
      links,
    ),
    settlementNone: settlementCard(
      T,
      "金曜の飲み会",
      { status: "none", payers: [], transfers: [], payeeNote: null, totalAmount: 0 },
      links,
    ),
    bills: billListCard(
      [
        { id: T, name: "金曜の飲み会", eventDate: "2026-12-11", total: 12400, current: true },
        { id: P, name: "二次会", eventDate: "2026-12-11", total: 6800, current: false },
      ],
      { create: links.web, edit: links.web },
      { id: T, name: "金曜の飲み会", isOwner: true },
    ),
    noBill: noBillCard(links.web),
    welcome: welcomeCard(),
    link: linkCard("https://warimeshi.com/line/link?t=x"),
    more: moreCard({ settings: links.web, help: links.web }),
    groupBind: groupBindCard(
      [{ id: T, name: "金曜の飲み会", eventDate: "2026-12-11", total: 12400, current: false }],
      links.web,
    ),
    invite: inviteMessages(
      "金曜の飲み会",
      "https://warimeshi.com/group/join/abc",
      true,
      links.order,
    )[1],
  }
}

function walk(node: unknown, visit: (n: Record<string, unknown>) => void) {
  if (Array.isArray(node)) node.forEach(n => walk(n, visit))
  else if (node && typeof node === "object") {
    visit(node as Record<string, unknown>)
    Object.values(node).forEach(v => walk(v, visit))
  }
}

describe("LINE cards", () => {
  it("stay within the Flex Message limits", () => {
    const all = samples()
    for (const [name, message] of Object.entries(all)) {
      const m = message as { type: string; altText?: string; contents?: unknown }
      expect(m.type, name).toBe("flex")
      expect(JSON.stringify(m.contents).length, name).toBeLessThan(30_000)
      expect((m.altText ?? "").length, name).toBeLessThanOrEqual(400)
      walk(m.contents, n => {
        if ((n.type === "postback" || n.type === "uri") && typeof n.label === "string")
          expect(n.label.length, name).toBeLessThanOrEqual(20)
        if (n.type === "postback") expect(String(n.data).length, name).toBeLessThanOrEqual(300)
        if (n.type === "text") expect(String(n.text)).not.toMatch(/\$\{|undefined|NaN/)
      })
    }
    if (process.env.LINE_CARD_SAMPLES)
      writeFileSync(
        process.env.LINE_CARD_SAMPLES,
        JSON.stringify(
          Object.fromEntries(
            Object.entries(all).map(([k, v]) => [k, (v as { contents: unknown }).contents]),
          ),
          null,
          2,
        ),
      )
  })

  it("shows who ordered what and the total, and caps long member lists", () => {
    const small = JSON.stringify(samples().orders)
    expect(small).toContain("生ビール ×3")
    expect(small).toContain("唐揚げ（4人で）")
    expect(small).toContain("20:15 時点")
    const large = JSON.stringify(samples().ordersLarge)
    expect(large).toContain("ほか 5人")
  })

  it("offers the paid toggle only where the reader may change it", () => {
    const s = JSON.stringify(samples().settlement)
    expect(s.match(/支払い済みにする|未払いに戻す/g)?.length).toBe(4) // 2つの行 × ラベルと表示
    expect(s).toContain("PayPay: tanaka-pay")
  })
})
