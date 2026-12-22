import { ChevronRight } from "lucide-react"
import { formatYen } from "@/lib/utils/format"
import type { Order, TableMember } from "@/lib/types/group"
import type { sharedOrderSource } from "@/lib/utils/shared-order"

export type DisplayOrder = {
  key: string
  orders: (Order & { member?: TableMember })[]
  memberNames: string[]
  itemName: string | null
  totalAmount: number
  isGrouped: boolean
  source: ReturnType<typeof sharedOrderSource>
}

export function OrderEntry({ entry, readOnly, onEdit }: {
  entry: DisplayOrder; readOnly: boolean; onEdit: () => void
}) {
  const title = entry.itemName || "品名なし"
  const source = entry.isGrouped ? entry.source : {
    unitPrice: entry.orders[0].unit_price, quantity: entry.orders[0].quantity,
  }
  const line = <>
    <span className="order-info">
      <span className="order-item">
        <strong>{title}</strong>
        {source && source.quantity > 1 && <span className="note">{formatYen(source.unitPrice)} × {source.quantity}</span>}
      </span>
      <span className="note">{entry.isGrouped ? entry.orders.map(o => `${o.member?.display_name || "不明"} ${formatYen(o.line_total)}`).join("、") : entry.memberNames[0]}</span>
    </span>
    <strong className="order-price">{formatYen(entry.totalAmount)}</strong>
  </>
  return readOnly ? <div className="order-entry">{line}</div> :
    <button type="button" className="order-entry" onClick={onEdit}>
      {line}<span className="sr-only">の注文を編集</span><ChevronRight size={16} aria-hidden />
    </button>
}
