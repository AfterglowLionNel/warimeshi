"use client"

import { useRef } from "react"
import type { BillingSettings } from "@/lib/utils/billing"
import { formatYen } from "@/lib/utils/format"
import { MAX_ORDER_TOTAL } from "@/lib/utils/money"

export function BillingFields({ value, onChange, disabled = false, prefix = "billing" }: {
  value: BillingSettings; onChange: (value: BillingSettings) => void; disabled?: boolean; prefix?: string
}) {
  const previousCover = useRef({ coverCount: 1, coverUnitPrice: 0 })
  const update = (patch: Partial<BillingSettings>) => onChange({ ...value, ...patch })
  const coverEnabled = value.coverCount !== 0
  const cover = value.coverCount * value.coverUnitPrice
  return <fieldset disabled={disabled} className="space-y-5">
    <div className="grid gap-3" style={{ gridTemplateColumns: value.taxMode === "excluded" ? "2fr 1fr" : "1fr" }}>
      <div className="min-w-0">
        <label className="block font-semibold mb-1.5" htmlFor={`${prefix}-tax`}>メニューの価格表示</label>
        <select id={`${prefix}-tax`} className="straight-input" value={value.taxMode} onChange={e => update({ taxMode: e.target.value as BillingSettings["taxMode"] })}>
          <option value="included">税込</option><option value="excluded">税抜</option>
        </select>
      </div>
      {value.taxMode === "excluded" && <>
        <div className="min-w-0">
          <label className="block font-semibold mb-1.5" htmlFor={`${prefix}-rate`}>税率</label>
          <select id={`${prefix}-rate`} value={value.taxRate} onChange={e => update({ taxRate: Number(e.target.value) as 8 | 10 })} className="straight-input">
            <option value="10">10％</option><option value="8">8％</option>
          </select>
        </div>
        <p className="col-span-full note">注文とお通しの合計に税を加えます。税額の1円未満は切り捨てます。</p>
      </>}
    </div>
    <div className="fine-rule pt-2">
      <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold" htmlFor={`${prefix}-cover`}>
        <input id={`${prefix}-cover`} type="checkbox" className="size-5 accent-primary" checked={coverEnabled} onChange={e => {
          if (e.target.checked) update(previousCover.current)
          else {
            previousCover.current = { coverCount: value.coverCount, coverUnitPrice: value.coverUnitPrice }
            update({ coverCount: 0, coverUnitPrice: 0 })
          }
        }} />
        お通しあり
      </label>
      {coverEnabled && <>
        <div className="grid grid-cols-2 gap-3 mt-2">
          <div>
            <label htmlFor={`${prefix}-count`} className="block mb-1.5 font-semibold">お通しの人数</label>
            <input id={`${prefix}-count`} type="number" inputMode="numeric" className="straight-input" min={1} max={10000} step={1} required
              value={Number.isNaN(value.coverCount) ? "" : value.coverCount} onChange={e => update({ coverCount: e.target.valueAsNumber || NaN })} />
          </div>
          <div>
            <label htmlFor={`${prefix}-price`} className="block mb-1.5 font-semibold">1人分（円）</label>
            <input id={`${prefix}-price`} type="number" inputMode="numeric" className="straight-input" min={0} max={10000000} step={1} required
              value={Number.isNaN(value.coverUnitPrice) ? "" : value.coverUnitPrice} onChange={e => update({ coverUnitPrice: e.target.valueAsNumber })} />
          </div>
        </div>
        {cover > MAX_ORDER_TOTAL ? <p role="alert" className="form-error">お通しの合計は1億円以下にしてください。</p>
          : value.coverCount > 0 && value.coverUnitPrice >= 0 && Number.isSafeInteger(cover) &&
            <p className="receipt-row mt-3" aria-live="polite"><span>お通しの合計{value.taxMode === "excluded" && "（税抜）"}</span><strong>{formatYen(cover)}</strong></p>}
        <p className="line-note">お通しは全員で均等に分けます。参加者が増えても、お通しの人数は変わりません。</p>
      </>}
    </div>
  </fieldset>
}
