import { describe, expect, it } from "vitest"
import type { Order, TableMember } from "@/lib/types/group"
import { filterOrders, groupOrderLines } from "@/lib/utils/order-ledger"

function line(
  id: string,
  who: string,
  price: number,
  quantity: number,
  name: string,
  shared = false,
): Order {
  return {
    id,
    member_id: who,
    member: { id: who, display_name: who } as TableMember,
    table_id: "table",
    item_name: name,
    unit_price: price,
    quantity,
    line_total: price * quantity,
    source_unit_price: shared ? 501 : null,
    source_quantity: shared ? 2 : null,
    is_shared: shared,
    shared_group_id: shared ? "dish" : null,
    created_by_user_id: null,
    deleted_at: null,
    created_at: "2026-12-18T19:00:0" + id + "Z",
    updated_at: "2026-12-18T19:00:10Z",
  }
}

const rows = [
  line("1", "葵", 501, 1, "刺身", true),
  line("2", "健太", 501, 1, "刺身", true),
  line("3", "葵", 900, 1, "定食"),
  line("4", "健太", 300, 4, "Ａセット"),
]
const dishes = groupOrderLines(rows)

describe("group order list", () => {
  it("keeps every share and its edit version when filtering by one diner", () => {
    const shown = filterOrders(dishes, "健太", "刺身", "created_at", "desc")
    expect(shown).toHaveLength(1)
    expect(shown[0]).toMatchObject({
      totalAmount: 1002,
      memberNames: ["葵", "健太"],
      source: { unitPrice: 501, quantity: 2 },
    })
    expect(shown[0].orders).toEqual(rows.slice(0, 2))
    expect(filterOrders(dishes, "葵", "健太", "display_name", "asc")).toEqual(shown)
  })
  it("compares displayed dish totals and quantities instead of individual portions", () => {
    expect(filterOrders(dishes, null, "", "amount", "desc").map(d => d.key)).toEqual([
      "4",
      "dish",
      "3",
    ])
    expect(filterOrders(dishes, null, "", "quantity", "asc").map(d => d.key)).toEqual([
      "3",
      "dish",
      "4",
    ])
    expect(filterOrders(dishes, null, "", "created_at", "desc").map(d => d.key)).toEqual([
      "4",
      "3",
      "dish",
    ])
    expect(dishes.map(d => d.totalAmount)).toEqual([1002, 900, 1200])
  })
  it("finds full-width input, unnamed items and empty results", () => {
    expect(filterOrders(dishes, null, " aセット ", "display_name", "asc")[0].key).toBe("4")
    expect(filterOrders(dishes, "葵", "Ａ", "amount", "asc")).toEqual([])
    expect(
      filterOrders(
        groupOrderLines([{ ...rows[2], item_name: null }]),
        null,
        "品名なし",
        "amount",
        "asc",
      ),
    ).toHaveLength(1)
  })
  it("never invents a unit price or quantity for an incomplete shared dish", () => {
    const partial = groupOrderLines([rows[0], rows[2]])
    for (const order of ["asc", "desc"] as const) {
      const shown = filterOrders(partial, null, "", "quantity", order)
      expect(shown[1]).toMatchObject({ source: null, totalAmount: 501 })
    }
  })
})
