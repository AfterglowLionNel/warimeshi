import type { ReactNode } from "react"
import type { Bill } from "@/lib/utils/billing"
import { BillBreakdown } from "../bill-breakdown"

/** 会計の合計と、税・お通し・チャージの内訳。children には、見出しの横に置く操作を渡す。 */
export function CheckoutTotal({
  bill,
  closed,
  memberCount,
  children,
}: {
  bill: Bill
  closed: boolean
  memberCount: number
  children: ReactNode
}) {
  const hasBreakdown =
    bill.coverSubtotal > 0 || bill.chargeSubtotal > 0 || bill.taxMode === "excluded"
  return (
    <div className="checkout-total">
      <div className="receipt-row">
        <h2 className="font-semibold">
          {closed ? "確定した合計" : "お会計"}
          <small>{memberCount}人</small>
        </h2>
        {children}
      </div>
      <strong className="yen">
        {bill.totalAmount.toLocaleString("ja-JP")}
        <small>円</small>
      </strong>
      {hasBreakdown && <BillBreakdown bill={bill} hideTotal />}
    </div>
  )
}
