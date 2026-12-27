"use client"

import { NumberField } from "@/components/layout/controls"
import type { BillingSettings } from "@/lib/utils/billing"

export function BillingFields({
  value,
  onChange,
  disabled = false,
  prefix = "billing",
}: {
  value: BillingSettings
  onChange: (value: BillingSettings) => void
  disabled?: boolean
  prefix?: string
}) {
  const update = (patch: Partial<BillingSettings>) => onChange({ ...value, ...patch })
  return (
    <fieldset disabled={disabled} className="space-y-5">
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: value.taxMode === "excluded" ? "2fr 1fr" : "1fr" }}
      >
        <div className="min-w-0">
          <label className="block font-semibold mb-1.5" htmlFor={`${prefix}-tax`}>
            入力する金額
          </label>
          <select
            id={`${prefix}-tax`}
            className="straight-input"
            value={value.taxMode}
            onChange={e => update({ taxMode: e.target.value as BillingSettings["taxMode"] })}
          >
            <option value="included">税込</option>
            <option value="excluded">税抜</option>
          </select>
        </div>
        {value.taxMode === "excluded" && (
          <>
            <div className="min-w-0">
              <label className="block font-semibold mb-1.5" htmlFor={`${prefix}-rate`}>
                税率
              </label>
              <select
                id={`${prefix}-rate`}
                value={value.taxRate}
                onChange={e => update({ taxRate: Number(e.target.value) as 8 | 10 })}
                className="straight-input"
              >
                <option value="10">10％</option>
                <option value="8">8％</option>
              </select>
            </div>
            <p className="col-span-full note">注文と追加料金の合計に消費税を加えます。</p>
          </>
        )}
      </div>
      <div className="fine-rule pt-4">
        <h3 className="font-semibold">
          1人あたりの追加料金<span className="note ml-2 font-normal">任意</span>
        </h3>
        <p className="line-note mt-1 mb-3">途中参加の人にも自動で加算されます。</p>
        <div className="grid gap-3">
          {(
            [
              ["coverUnitPrice", "お通し"],
              ["chargeUnitPrice", "テーブルチャージ"],
            ] as const
          ).map(([key, name]) => {
            const id = prefix + "-" + key
            return (
              <div key={key} className="flex items-center justify-between gap-2">
                <label htmlFor={id} className="text-sm font-medium">
                  {name}
                </label>
                <div className="w-[49%] min-w-0">
                  <NumberField
                    id={id}
                    value={value[key] ? String(value[key]) : ""}
                    placeholder="0"
                    aria-label={name + "（1人あたり）"}
                    maxLength={10}
                    onChange={raw => {
                      if (/^\d*$/.test(raw)) update({ [key]: Number(raw) })
                    }}
                    error={value[key] > 10_000_000 ? "1,000万円以下で入力してください" : undefined}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </fieldset>
  )
}
