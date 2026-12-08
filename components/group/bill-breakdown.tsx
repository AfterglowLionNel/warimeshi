import type { Bill } from "@/lib/utils/billing"
import { formatCurrency } from "@/lib/utils/format"

export function BillBreakdown({ bill }: { bill: Bill }) {
  return <dl className="space-y-2 text-sm tabular-nums">
    <div className="flex justify-between gap-3"><dt>注文小計（{bill.taxMode === "excluded" ? "税抜" : "税込"}）</dt><dd>{formatCurrency(bill.orderSubtotal)}</dd></div>
    {bill.coverCount > 0 && <div className="flex justify-between gap-3"><dt>お通し {bill.coverCount}人 × {formatCurrency(bill.coverUnitPrice)}</dt><dd>{formatCurrency(bill.coverSubtotal)}</dd></div>}
    {bill.taxMode === "excluded" && <div className="flex justify-between gap-3"><dt>消費税 {bill.taxRate}％</dt><dd>{formatCurrency(bill.taxAmount)}</dd></div>}
    <div className="flex justify-between gap-3 border-t pt-2 font-semibold"><dt>税込合計</dt><dd>{formatCurrency(bill.totalAmount)}</dd></div>
  </dl>
}
