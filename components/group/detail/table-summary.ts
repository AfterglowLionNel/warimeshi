import type { TableView } from "@/lib/services/table-view"
import { billingSettings, calculateBill } from "@/lib/utils/billing"

const MEMBER_COLORS = [
  "#dcebf4",
  "#fce8c3",
  "#d6eee4",
  "#f8dfdf",
  "#e9e1f5",
  "#e6edcc",
  "#fae0cc",
  "#e0e5f9",
]

/** サーバーから届いた内容から、画面に出す合計、各自の注文額、参加者の色を求める。 */
export function summarizeTable({ table, members, orders }: TableView) {
  const membersById = new Map(members.map(member => [member.id, member]))
  const billing = billingSettings(table.billing_settings)
  const orderSubtotal = orders.reduce((sum, order) => sum + order.line_total, 0)
  return {
    orders: orders.map(order => ({ ...order, member: membersById.get(order.member_id) })),
    billing,
    bill: calculateBill(orderSubtotal, billing, members.length),
    memberAmounts: members.map(member => {
      const own = orders.filter(order => order.member_id === member.id)
      return {
        member,
        amount: own.reduce((sum, order) => sum + order.line_total, 0),
        count: own.length,
      }
    }),
    // 参加した順に届くので、あとから人が増えても、先にいた人の色は変わらない。
    memberColors: Object.fromEntries(
      members.map((member, index) => [member.id, MEMBER_COLORS[index % MEMBER_COLORS.length]]),
    ),
  }
}
