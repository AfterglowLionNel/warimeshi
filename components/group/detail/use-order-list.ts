import { useEffect, useMemo, useState } from "react"
import type { Order, TableMember } from "@/lib/types/group"
import { filterOrders, groupOrderLines } from "@/lib/utils/order-ledger"

const PAGE_SIZE = 10
export const ORDER_SORTS = [
  { field: "created_at", direction: "desc", label: "新しい順" },
  { field: "created_at", direction: "asc", label: "古い順" },
  { field: "amount", direction: "desc", label: "金額が高い順" },
  { field: "amount", direction: "asc", label: "金額が低い順" },
  { field: "quantity", direction: "desc", label: "数量が多い順" },
  { field: "quantity", direction: "asc", label: "数量が少ない順" },
  { field: "display_name", direction: "asc", label: "名前順" },
  { field: "display_name", direction: "desc", label: "名前の逆順" },
] as const

export type OrderList = ReturnType<typeof useOrderList>

/** 注文一覧の絞り込み、並べ替え、ページ分け。ほかの表示に切り替えても残す。 */
export function useOrderList(orders: Order[], members: TableMember[]) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [sortIndex, setSortIndex] = useState(0)
  const [page, setPage] = useState(1)
  const { field, direction } = ORDER_SORTS[sortIndex]
  // 絞り込んだ人がテーブルから外れたら、全員の注文を出す。
  const selectedMember = members.find(member => member.id === selectedId)
  const memberId = selectedMember?.id ?? null

  const entries = useMemo(() => groupOrderLines(orders), [orders])
  const matched = useMemo(
    () => filterOrders(entries, memberId, query, field, direction),
    [entries, memberId, query, field, direction],
  )
  const totalPages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE))
  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  return {
    count: entries.length,
    matchedCount: matched.length,
    shown: matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    selectedMember,
    memberId,
    query,
    sortIndex,
    page,
    totalPages,
    movePage(delta: 1 | -1) {
      setPage(current => Math.min(totalPages, Math.max(1, current + delta)))
    },
    changeFilter(nextMemberId: string | null, nextQuery = "") {
      setSelectedId(nextMemberId)
      setQuery(nextQuery)
      setPage(1)
    },
    changeSort(index: number) {
      setSortIndex(index)
      setPage(1)
    },
  }
}
