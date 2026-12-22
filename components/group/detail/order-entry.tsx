import { Pencil, UsersRound } from "lucide-react"
import { formatYen } from "@/lib/utils/format"
import type { DisplayOrder } from "@/lib/utils/order-ledger"

export function OrderEntry({ entry, readOnly, onEdit, colors, selected }: {
  entry: DisplayOrder
  readOnly: boolean
  onEdit: () => void
  colors: Record<string, string>
  selected: string | null
}) {
  const { source, orders, memberNames, totalAmount, isGrouped } = entry
  const title = entry.itemName || "品名なし"
  const line = <>
    <span className="order-person" data-long-name={(!isGrouped && memberNames[0].length >= 5) || undefined}>
      {isGrouped
        ? <span className="member-ink shared-ink"><UsersRound size={15} aria-hidden /><span>{orders.length}人<span className="shared-word">でシェア</span></span></span>
        : <span className="member-ink" style={{ backgroundColor: colors[orders[0].member_id] }}><bdi>{memberNames[0]}</bdi></span>}
    </span>
    <span className="order-info">
      <strong>{title}</strong>
      {source && source.quantity > 1 && <span className="order-unit-mobile">{formatYen(source.unitPrice)} × {source.quantity}</span>}
    </span>
    <span className="order-unit"><span className="sr-only">単価 </span>{source ? formatYen(source.unitPrice) : "—"}</span>
    <span className="order-quantity"><span className="sr-only">数量 </span>{source ? source.quantity.toLocaleString("ja-JP") : "—"}</span>
    <strong className="order-price"><span className="sr-only">金額 </span>{formatYen(totalAmount)}</strong>
    {!readOnly && <Pencil className="order-pencil" size={16} aria-hidden />}
    {isGrouped && <span className="order-parts">
      {orders.map((o, index) => <span className={selected === o.member_id ? "chosen-share" : undefined} key={o.id}>
        <bdi>{memberNames[index]}</bdi> {formatYen(o.line_total)}
      </span>)}
    </span>}
  </>
  return readOnly ? <div className="order-entry">{line}</div> :
    <button type="button" className="order-entry" onClick={onEdit}>
      {line}<span className="sr-only">の注文を編集</span>
    </button>
}
