import { type Bill } from "@/lib/utils/billing"
import { formatYen } from "@/lib/utils/format"
import { Yen } from "@/components/layout/controls"

export function TotalCard({ bill, count, people = 0, compact = false }: {
  bill: Bill; count: number; people?: number; compact?: boolean
}) {
  if (compact) return <div className="receipt-row fine-rule py-2">
    <span>合計</span><strong>{bill.totalAmount.toLocaleString("ja-JP")}円</strong>
  </div>
  const equal = people > 1 ? Math.floor(bill.totalAmount / people) : 0
  return <section className="receipt bill-total" aria-label="注文の合計">
    <div className="receipt-row">
      <span>注文 {count}件</span>
      <div className="flex flex-wrap items-baseline justify-end gap-x-2"><h2 className="font-semibold">合計</h2><Yen amount={bill.totalAmount} /></div>
    </div>
    {people > 1 && bill.totalAmount > 0 && <div className="receipt-row equal-estimate">
      <span>1人あたり（均等割り）</span>
      <strong>{formatYen(equal)}{bill.totalAmount % people > 0 && "〜" + formatYen(equal + 1)}</strong>
    </div>}
    {(bill.taxMode === "excluded" || bill.coverSubtotal > 0) && <div className="receipt-line note flex flex-wrap gap-x-3">
      <span>注文 {bill.orderSubtotal.toLocaleString("ja-JP")}円</span>
      {bill.coverSubtotal > 0 && <span>お通し {bill.coverCount}人分 {bill.coverSubtotal.toLocaleString("ja-JP")}円</span>}
      {bill.taxMode === "excluded" && <span>消費税 {bill.taxRate}% {bill.taxAmount.toLocaleString("ja-JP")}円</span>}
    </div>}
  </section>
}
