import { describe, expect, it } from "vitest"
import { summarizeTable } from "@/components/group/detail/table-summary"
import type { TableView } from "@/lib/services/table-view"
import type { Order, TableMember } from "@/lib/types/group"

const member = (id: string) => ({ id, display_name: id + "さん" }) as TableMember
const order = (member_id: string, line_total: number) =>
  ({ id: `${member_id}-${line_total}`, member_id, line_total }) as Order
const table = (members: TableMember[], orders: Order[], billing_settings: unknown = null) =>
  ({ table: { billing_settings }, members, orders }) as TableView

describe("what the table page shows", () => {
  it("adds up the orders of each member, including those without any", () => {
    const [a, b, c] = ["a", "b", "c"].map(member)
    const { bill, memberAmounts } = summarizeTable(
      table([a, b, c], [order("a", 500), order("b", 300), order("a", 200)]),
    )
    expect(bill.totalAmount).toBe(1000)
    expect(memberAmounts).toEqual([
      { member: a, amount: 700, count: 2 },
      { member: b, amount: 300, count: 1 },
      { member: c, amount: 0, count: 0 },
    ])
  })

  it("puts the member on each order", () => {
    const { orders } = summarizeTable(table([member("a")], [order("a", 500), order("gone", 100)]))
    expect(orders.map(o => o.member?.display_name)).toEqual(["aさん", undefined])
  })

  it("keeps the colors of earlier members when someone joins", () => {
    const ids = Array.from({ length: 10 }, (_, i) => `m${i}`)
    const before = summarizeTable(table(ids.slice(0, 9).map(member), [])).memberColors
    const after = summarizeTable(table(ids.map(member), [])).memberColors
    expect(after).toMatchObject(before)
    expect(new Set(Object.values(after).slice(0, 8)).size).toBe(8)
    expect(after.m8).toBe(after.m0)
  })
})
