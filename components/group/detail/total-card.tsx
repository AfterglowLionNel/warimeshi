"use client"

import { Radio } from "lucide-react"
import type { TableMember } from "@/lib/types/group"
import { splitBill, type Bill } from "@/lib/utils/billing"

/** 黒地の合計カード。「1人あたり」は精算と同じ計算（均等割り）で出し、1円の差があるときは幅で示す。 */
export function TotalCard({ bill, byMember, orderCount, memberCount, memberColorMap, connected, compact = false }: {
  bill: Bill
  byMember: { member: TableMember; amount: number }[]
  orderCount: number
  memberCount: number
  memberColorMap: Record<string, string>
  connected: boolean
  // メニューから選ぶ表示では、商品に場所を譲って1行にする。
  compact?: boolean
}) {
  const shares = memberCount > 0 ? splitBill(bill, Array.from({ length: memberCount }, () => 1), "equal") : []
  const max = shares.length ? Math.max(...shares) : 0
  const min = shares.length ? Math.min(...shares) : 0
  const perPerson = min === max ? `¥${max.toLocaleString()}` : `¥${min.toLocaleString()}〜${max.toLocaleString()}`
  if (compact) {
    return (
      <div className="flex items-baseline justify-between gap-3 rounded-[14px] px-4 py-2.5" style={{ background: "var(--wm-ink)", color: "#fff" }}>
        <div className="flex items-baseline gap-2">
          <span className="text-[11px] font-semibold tracking-[.1em] opacity-60">合計</span>
          <span className="wm-num text-[18px] font-bold leading-none">¥{bill.totalAmount.toLocaleString()}</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-[11px] font-semibold opacity-60">1人あたり</span>
          <span className="wm-num text-[14px] font-bold leading-none">{perPerson}</span>
        </div>
      </div>
    )
  }
  return (
    <div className="rounded-2xl p-5" style={{ background: "var(--wm-ink)", color: "#fff" }}>
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[11px] font-semibold tracking-[.1em] opacity-60">合計</div>
          <div className="wm-num mt-1 text-[30px] font-bold leading-none tracking-tight">
            ¥{bill.totalAmount.toLocaleString()}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] font-semibold tracking-[.1em] opacity-60">1人あたり</div>
          <div className={`wm-num mt-1 whitespace-nowrap font-bold ${min === max ? "text-[22px]" : "text-[17px] leading-[33px]"}`}>{perPerson}</div>
        </div>
      </div>
      {/* 税抜の会計とお通しのある会計では、合計の内訳を1行で示す。 */}
      {(bill.taxMode === "excluded" || bill.coverSubtotal > 0) && (
        <div className="wm-num mt-2 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11.5px] opacity-75">
          <span>注文 ¥{bill.orderSubtotal.toLocaleString()}</span>
          {bill.coverSubtotal > 0 && <span>＋ お通し {bill.coverCount}人 ¥{bill.coverSubtotal.toLocaleString()}</span>}
          {bill.taxMode === "excluded" && <span>＋ 消費税{bill.taxRate}％ ¥{bill.taxAmount.toLocaleString()}</span>}
        </div>
      )}
      {/* メンバー別進捗バー */}
      {bill.totalAmount > 0 && byMember.some((b) => b.amount > 0) ? (
        <div className="mt-3.5 flex h-1.5 overflow-hidden rounded-full bg-white/[0.1]">
          {byMember
            .filter((b) => b.amount > 0)
            .map(({ member, amount }) => (
              <div
                key={member.id}
                style={{
                  width: `${(amount / Math.max(1, bill.orderSubtotal)) * 100}%`,
                  background: memberColorMap[member.id] || "#9A9892",
                }}
              />
            ))}
        </div>
      ) : (
        <div
          className="mt-3.5 h-1.5 overflow-hidden rounded-full"
          style={{ background: "rgba(255,255,255,0.1)" }}
          aria-hidden="true"
        />
      )}
      <div className="mt-2.5 flex items-center justify-between text-[11px] opacity-70">
        <span>注文 {orderCount} 件</span>
        <span className="inline-flex items-center gap-1" role="status">
          <Radio className="h-3 w-3" aria-hidden="true" />
          {connected ? "リアルタイム同期" : "再接続中（30秒ごとに更新）"}
        </span>
      </div>
    </div>
  )
}
