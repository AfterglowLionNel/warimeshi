import { feeLines, type Bill } from "@/lib/utils/billing"
import { formatYen } from "@/lib/utils/format"

export function BillBreakdown({ bill, hideTotal }: { bill: Bill; hideTotal?: boolean }) {
  return (
    <dl className="space-y-2 text-sm tabular-nums">
      <div className="flex justify-between gap-3">
        <dt>注文小計（{bill.taxMode === "excluded" ? "税抜" : "税込"}）</dt>
        <dd>{formatYen(bill.orderSubtotal)}</dd>
      </div>
      {feeLines(bill).map(fee => (
        <div key={fee.name} className="flex justify-between gap-2">
          <dt>
            {fee.name}{" "}
            <span className="inline-block">
              {fee.count}人 × {formatYen(fee.unitPrice)}
            </span>
          </dt>
          <dd className="shrink-0">{formatYen(fee.subtotal)}</dd>
        </div>
      ))}
      {bill.taxMode === "excluded" && (
        <div className="flex justify-between gap-3">
          <dt>消費税 {bill.taxRate}％</dt>
          <dd>{formatYen(bill.taxAmount)}</dd>
        </div>
      )}
      {!hideTotal && (
        <div className="flex justify-between gap-3 border-t pt-2 font-semibold">
          <dt>税込合計</dt>
          <dd>{formatYen(bill.totalAmount)}</dd>
        </div>
      )}
    </dl>
  )
}
