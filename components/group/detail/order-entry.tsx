import { Pencil, Trash2 } from "lucide-react"
import { ConfirmAction } from "@/components/layout/controls"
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

export function OrderEntry({ entry, readOnly, onEdit, onDelete }: {
  entry: DisplayOrder; readOnly: boolean; onEdit: () => void; onDelete: () => void
}) {
  const title = entry.itemName || "品名なし"
  const amount = entry.totalAmount.toLocaleString("ja-JP")
  const source = entry.isGrouped ? entry.source : {
    unitPrice: entry.orders[0].unit_price, quantity: entry.orders[0].quantity,
  }
  return <div className="order-entry">
    <div className="order-info">
      <div className="order-item">
        <strong>{title}</strong>
        {source && source.quantity > 1 && <span className="note">{source.unitPrice.toLocaleString("ja-JP")}円 × {source.quantity}</span>}
      </div>
      {entry.isGrouped ?
        <details className="note">
          <summary>{entry.memberNames.join("、")}でシェア</summary>
          <ul>{entry.orders.map(o => <li className="receipt-row" key={o.id}><span>{o.member?.display_name || "不明"}</span><span>{o.line_total.toLocaleString("ja-JP")}円</span></li>)}</ul>
        </details>
        : <span className="note">{entry.memberNames[0]}</span>}
    </div>
    <div className="order-price"><strong>{amount}円</strong></div>
    {!readOnly && <div className="order-tools">
      <button className="plain-action" type="button" aria-label={`${title}の注文を編集`} onClick={onEdit}>
        <Pencil size={16} />
      </button>
      <ConfirmAction title={entry.isGrouped ? "シェアした注文を削除しますか？" : "注文を削除しますか？"}
        detail={`${entry.memberNames.join("、")}の「${title}」${amount}円を削除します。`} action="削除する" onConfirm={onDelete}>
        <button className="plain-action" type="button" aria-label={`${title}の注文を削除`}><Trash2 size={16} /></button>
      </ConfirmAction>
    </div>}
  </div>
}
