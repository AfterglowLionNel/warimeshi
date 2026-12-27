import { ArrowDown } from "lucide-react"
import { feeLines, type Bill } from "@/lib/utils/billing"
import { formatYen } from "@/lib/utils/format"
import { Yen } from "@/components/layout/controls"

export function TotalCard({
  bill,
  count,
  people = 0,
  compact = false,
  onJump,
}: {
  bill: Bill
  count: number
  people?: number
  compact?: boolean
  onJump?: () => void
}) {
  if (compact)
    return (
      <div className="receipt-row fine-rule py-2">
        <span>合計</span>
        <strong>{bill.totalAmount.toLocaleString("ja-JP")}円</strong>
      </div>
    )
  const equal = people > 1 ? Math.floor(bill.totalAmount / people) : 0
  const jump = people > 4 && count > 0 && onJump
  return (
    <section className="receipt bill-total" aria-label="注文の合計">
      <div className="receipt-row">
        <span className={jump ? "order-count-desktop" : undefined}>注文 {count}件</span>
        {jump && (
          <button
            type="button"
            className="action-link order-skip"
            onClick={jump}
            aria-controls="order-results"
          >
            注文 {count}件<span className="sr-only">の一覧へ</span>
            <ArrowDown size={15} aria-hidden />
          </button>
        )}
        <div className="flex flex-wrap items-baseline justify-end gap-x-2">
          <h2 className="font-semibold">合計</h2>
          <Yen amount={bill.totalAmount} />
        </div>
      </div>
      {people > 1 && bill.totalAmount > 0 && (
        <div className="receipt-row equal-estimate">
          <span>1人あたり（均等割り）</span>
          <strong>
            {formatYen(equal)}
            {bill.totalAmount % people > 0 && "〜" + formatYen(equal + 1)}
          </strong>
        </div>
      )}
      {(bill.taxMode === "excluded" || feeLines(bill).length > 0) && (
        <div className="receipt-line note flex flex-wrap gap-x-3">
          <span>注文 {bill.orderSubtotal.toLocaleString("ja-JP")}円</span>
          {feeLines(bill).map(fee => (
            <span key={fee.name}>
              {fee.name} {fee.count}人分 {formatYen(fee.subtotal)}
            </span>
          ))}
          {bill.taxMode === "excluded" && (
            <span>
              消費税 {bill.taxRate}% {bill.taxAmount.toLocaleString("ja-JP")}円
            </span>
          )}
        </div>
      )}
    </section>
  )
}
