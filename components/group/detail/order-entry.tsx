import { Pencil, UsersRound } from "lucide-react"
import { formatYen } from "@/lib/utils/format"
import type { DisplayOrder } from "@/lib/utils/order-ledger"

export function OrderEntry({
  entry,
  readOnly,
  onEdit,
  colors,
  selected,
}: {
  entry: DisplayOrder
  readOnly: boolean
  onEdit: (button: HTMLButtonElement) => void
  colors: Record<string, string>
  selected: string | null
}) {
  const { source, orders, memberNames, totalAmount, isGrouped } = entry
  const title = entry.itemName || "品名なし"
  return (
    <tbody
      className="order-entry"
      onClick={
        readOnly
          ? undefined
          : event => {
              // A click on any cell or keyboard activation of the button bubbles to this dish.
              const button = event.currentTarget.querySelector("button")
              if (button) onEdit(button)
            }
      }
    >
      <tr>
        <td className="order-person">
          {isGrouped ? (
            <span className="member-ink shared-ink">
              <UsersRound size={15} aria-hidden />
              <span>
                {orders.length}人<span className="shared-word">でシェア</span>
              </span>
            </span>
          ) : (
            <span className="member-ink" style={{ backgroundColor: colors[orders[0].member_id] }}>
              <bdi>{memberNames[0]}</bdi>
            </span>
          )}
        </td>
        <th scope="row" className="order-info">
          <strong>{title}</strong>
          {source && source.quantity > 1 && (
            <span className="order-unit-mobile">
              {formatYen(source.unitPrice)} × {source.quantity}
            </span>
          )}
        </th>
        <td className="order-unit">{source ? formatYen(source.unitPrice) : "—"}</td>
        <td className="order-quantity">{source ? source.quantity.toLocaleString("ja-JP") : "—"}</td>
        <td className="order-price">{formatYen(totalAmount)}</td>
        {!readOnly && (
          <td className="order-command">
            <button
              type="button"
              className="row-action"
              aria-haspopup="dialog"
              aria-label={`${memberNames.join("、")}の${title}、${formatYen(totalAmount)}の注文を編集`}
              title="注文を編集"
            >
              <Pencil size={16} aria-hidden />
            </button>
          </td>
        )}
      </tr>
      {isGrouped && (
        <tr className="share-breakdown">
          <td colSpan={readOnly ? 5 : 6}>
            <span className="order-parts">
              {orders.map((o, index) => (
                <span className={selected === o.member_id ? "chosen-share" : undefined} key={o.id}>
                  <bdi>{memberNames[index]}</bdi> {formatYen(o.line_total)}
                </span>
              ))}
            </span>
          </td>
        </tr>
      )}
    </tbody>
  )
}
