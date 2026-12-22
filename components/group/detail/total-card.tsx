import { splitBill, type Bill } from "@/lib/utils/billing"
import { Yen } from "@/components/layout/controls"

export function TotalCard({ bill, memberCount, compact = false, checkout = false }: {
  bill: Bill
  memberCount: number
  compact?: boolean
  checkout?: boolean
}) {
  const shares = memberCount ? splitBill(bill, Array.from({ length: memberCount }, () => 1), "equal") : []
  const high = shares.length ? Math.max(...shares) : 0
  const low = shares.length ? Math.min(...shares) : 0
  const total = bill.totalAmount.toLocaleString("ja-JP")
  if (compact) return <div className="receipt-row fine-rule py-2">
    <span>合計</span><strong>{total}円</strong>
  </div>
  return <section className="receipt bill-total" aria-label="注文の合計">
    <div className="receipt-row">
      <div>
        <h2 className="font-semibold">合計</h2>
        <Yen amount={bill.totalAmount} />
      </div>
      {!checkout && memberCount > 1 && <div className="text-right">
        <p className="note">{memberCount}人で均等に割ると</p>
        <strong className="text-lg">{low.toLocaleString("ja-JP")}{low !== high && `〜${high.toLocaleString("ja-JP")}`}円</strong>
      </div>}
      {checkout && <span className="note">{memberCount}人分</span>}
    </div>
    {(bill.taxMode === "excluded" || bill.coverSubtotal > 0) && <div className="receipt-line note flex flex-wrap gap-x-3">
      <span>注文 {bill.orderSubtotal.toLocaleString("ja-JP")}円</span>
      {bill.coverSubtotal > 0 && <span>お通し {bill.coverCount}人分 {bill.coverSubtotal.toLocaleString("ja-JP")}円</span>}
      {bill.taxMode === "excluded" && <span>消費税 {bill.taxRate}% {bill.taxAmount.toLocaleString("ja-JP")}円</span>}
    </div>}
  </section>
}
