"use client"

import { useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { BillingSettings } from "@/lib/utils/billing"

export function BillingFields({ value, onChange, disabled = false, prefix = "billing" }: {
  value: BillingSettings; onChange: (value: BillingSettings) => void; disabled?: boolean; prefix?: string
}) {
  const [coverEnabled, setCoverEnabled] = useState(value.coverCount > 0)
  const update = (patch: Partial<BillingSettings>) => onChange({ ...value, ...patch })
  return <fieldset disabled={disabled} className="space-y-6">
    <div className="space-y-2">
      <Label htmlFor={`${prefix}-tax`} className="text-base">メニューの価格表示</Label>
      <select id={`${prefix}-tax`} value={value.taxMode} onChange={e => update({ taxMode: e.target.value as BillingSettings["taxMode"] })} className="h-12 w-full rounded-md border bg-background px-3 text-base">
        <option value="included">税込</option><option value="excluded">税抜</option>
      </select>
      <p className="text-sm text-muted-foreground">このテーブルの商品とお通しに共通で適用します。</p>
    </div>
    {value.taxMode === "excluded" && <div className="space-y-2">
      <Label htmlFor={`${prefix}-rate`} className="text-base">税率</Label>
      <select id={`${prefix}-rate`} value={value.taxRate} onChange={e => update({ taxRate: Number(e.target.value) as 8 | 10 })} className="h-12 w-full rounded-md border bg-background px-3 text-base">
        <option value="10">10％</option><option value="8">8％</option>
      </select>
      <p className="text-sm text-muted-foreground">注文とお通しの合計に税を加えます。税額の1円未満は切り捨てます。</p>
    </div>}
    <div className="space-y-3 border-t pt-5">
      <label className="flex min-h-11 cursor-pointer items-center gap-3" htmlFor={`${prefix}-cover`}>
        <input id={`${prefix}-cover`} type="checkbox" className="size-5 accent-primary" checked={coverEnabled} onChange={e => { setCoverEnabled(e.target.checked); update({ coverCount: e.target.checked ? 1 : 0, coverUnitPrice: e.target.checked ? value.coverUnitPrice : 0 }) }} />
        <span>お通しあり</span>
      </label>
      {coverEnabled && <>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2"><Label htmlFor={`${prefix}-count`} className="text-base">お通しの人数</Label><Input id={`${prefix}-count`} type="number" inputMode="numeric" min={1} max={10000} step={1} required value={Number.isNaN(value.coverCount) ? "" : value.coverCount} onChange={e => update({ coverCount: e.target.value === "" ? NaN : Number(e.target.value) })} className="h-12 text-base" /></div>
          <div className="space-y-2"><Label htmlFor={`${prefix}-price`} className="text-base">1人分の単価（円）</Label><Input id={`${prefix}-price`} type="number" inputMode="numeric" min={0} max={10000000} step={1} required value={Number.isNaN(value.coverUnitPrice) ? "" : value.coverUnitPrice} onChange={e => update({ coverUnitPrice: e.target.value === "" ? NaN : Number(e.target.value) })} className="h-12 text-base" /></div>
        </div>
        <p className="text-sm text-muted-foreground">人数×単価の合計を、参加者全員で均等に分けます。あとから参加者が増えても、お通しの人数は自動では変わりません。</p>
      </>}
    </div>
  </fieldset>
}
