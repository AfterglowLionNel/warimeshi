"use client"

import { useState } from "react"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Plus, SlidersHorizontal, Trash2 } from "lucide-react"
import { NumberField, ConfirmAction } from "@/components/layout/controls"
import {
  adjustmentError,
  DAIKO_PRESETS,
  fareDraft,
  fareErrors,
  MODIFIER_PRESETS,
  TAXI_PRESETS,
  type FareDraft,
  type TaxiDraft,
} from "./taxi-draft"

export function FareOptions({
  draft,
  update,
}: {
  draft: TaxiDraft
  update: (changes: Partial<TaxiDraft>) => void
}) {
  const { vehicle, settings, adjustments } = draft
  const current = settings[vehicle]
  const [open, setOpen] = useState(false)
  const applied = adjustments.filter(m => m.enabled).length
  return (
    <div className="fare-options">
      <div className="flex flex-wrap justify-between gap-2 items-center">
        <label htmlFor="taxi-vehicle" className="font-semibold">
          車種
        </label>
        <select
          id="taxi-vehicle"
          className="straight-input w-auto"
          value={vehicle}
          onChange={e => update({ vehicle: e.target.value === "taxi" ? "taxi" : "daiko" })}
        >
          <option value="taxi">タクシー</option>
          <option value="daiko">運転代行</option>
        </select>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={draft.night}
            onChange={e => update({ night: e.target.checked })}
          />
          深夜割増 20%
        </label>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <button type="button" className="action-link">
            <SlidersHorizontal size={16} aria-hidden />
            料金設定・割増・割引
          </button>
        </DialogTrigger>
        <p className="line-note">
          初乗り {current.basePrice || "–"}円、加算 {current.perKmPrice || "–"}円/km、迎車{" "}
          {current.pickupFee || "–"}円{!!applied && `、調整 ${applied}件`}
        </p>
        <DialogContent className="fare-dialog">
          <DialogTitle className="pr-7">料金設定・割増・割引</DialogTitle>
          <FareForm
            initial={draft}
            onApply={changes => {
              update(changes)
              setOpen(false)
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function FareForm({
  initial,
  onApply,
}: {
  initial: TaxiDraft
  onApply: (changes: Pick<TaxiDraft, "settings" | "adjustments">) => void
}) {
  const [draft, setDraft] = useState(initial)
  const { vehicle, settings, adjustments } = draft
  const current = settings[vehicle]
  function update(changes: Partial<TaxiDraft>) {
    setDraft(prev => ({ ...prev, ...changes }))
  }
  const errors = fareErrors(draft)
  const invalid =
    Object.keys(errors).length > 0 || adjustments.some(m => m.enabled && adjustmentError(m))
  function setFare(fare: FareDraft) {
    update({ settings: { ...settings, [vehicle]: fare } })
  }
  function setting(key: keyof FareDraft, title: string, unit = "円") {
    return (
      <div>
        <label className="block mb-1" htmlFor={key}>
          {title}
        </label>
        <NumberField
          unit={unit}
          inputMode={unit === "km" ? "decimal" : "numeric"}
          maxLength={32}
          id={key}
          value={current[key]}
          onChange={raw => setFare({ ...current, [key]: raw })}
          error={errors[key]}
        />
      </div>
    )
  }
  function add(preset = { name: "", amount: 0, type: "fixed" as "fixed" | "percent" }) {
    update({
      adjustments: [
        ...adjustments,
        {
          id: crypto.randomUUID(),
          name: preset.name,
          amount: String(Math.abs(preset.amount)),
          type: preset.type,
          direction: preset.amount < 0 ? "subtract" : "add",
          enabled: true,
        },
      ],
    })
  }
  function modify(id: string, changes: Partial<TaxiDraft["adjustments"][number]>) {
    update({ adjustments: adjustments.map(m => (m.id === id ? { ...m, ...changes } : m)) })
  }
  const presets = Object.values(vehicle === "taxi" ? TAXI_PRESETS : DAIKO_PRESETS)
  return (
    <>
      <div className="fare-options-body">
        <DialogDescription className="mb-3">
          最初に入っている金額は一例です。利用する会社の料金に合わせて変えられます。
        </DialogDescription>
        <select
          aria-label="料金例を選んで反映"
          value=""
          className="straight-input"
          onChange={e => {
            if (e.target.value) setFare(fareDraft(presets[Number(e.target.value)].settings))
          }}
        >
          <option disabled value="">
            料金例から入力
          </option>
          {presets.map((preset, index) => (
            <option key={preset.label} value={index}>
              {preset.label} {preset.subLabel}
            </option>
          ))}
        </select>
        <div className="fare-grid">
          {setting("baseKm", "初乗り距離", "km")}
          {setting("basePrice", "初乗り料金")}
          {setting("perKmPrice", "1kmの加算額")}
          {setting("pickupFee", "迎車料金")}
        </div>
        <h3 className="mt-4 font-semibold">
          長距離割増<span className="ml-2 note">任意</span>
        </h3>
        <div className="fare-grid">
          {setting("extraFromKm", "割増の開始距離", "km")}
          {setting("extraPerKm", "1kmの割増額")}
        </div>
        <h3 className="mt-4 font-semibold">割増・割引を追加</h3>
        <p className="note mt-1">割合での調整は、迎車料金を含む基本料金にかかります。</p>
        {adjustments.map((mod, index) => (
          <fieldset className="fine-rule grid gap-2 py-3 mt-3" key={mod.id}>
            <legend className="sr-only">調整 {index + 1}</legend>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 shrink-0 min-h-11">
                <input
                  type="checkbox"
                  checked={mod.enabled}
                  onChange={e => modify(mod.id, { enabled: e.target.checked })}
                />
                適用
              </label>
              <input
                className="straight-input"
                maxLength={100}
                aria-label="調整名"
                placeholder="項目名"
                value={mod.name}
                onChange={e => modify(mod.id, { name: e.target.value })}
              />
              <ConfirmAction
                title="この調整を削除しますか？"
                detail={mod.name || `調整 ${index + 1}`}
                action="削除する"
                onConfirm={() => update({ adjustments: adjustments.filter(m => m.id !== mod.id) })}
              >
                <button
                  type="button"
                  aria-label={`${mod.name || "調整 " + (index + 1)}を削除`}
                  className="plain-action min-w-11"
                >
                  <Trash2 size={18} />
                </button>
              </ConfirmAction>
            </div>
            <div className="modifier-row">
              <select
                className="straight-input"
                aria-label="割増または割引"
                value={mod.direction}
                onChange={e =>
                  modify(mod.id, { direction: e.target.value === "add" ? "add" : "subtract" })
                }
              >
                <option value="add">割増</option>
                <option value="subtract">割引</option>
              </select>
              <NumberField
                unit=""
                aria-label="調整額"
                inputMode={mod.type === "percent" ? "decimal" : "numeric"}
                value={mod.amount}
                maxLength={32}
                onChange={amount => modify(mod.id, { amount })}
              />
              <select
                className="straight-input"
                aria-label="調整の単位"
                value={mod.type}
                onChange={e =>
                  modify(mod.id, { type: e.target.value === "fixed" ? "fixed" : "percent" })
                }
              >
                <option value="fixed">円</option>
                <option value="percent">%</option>
              </select>
            </div>
            {mod.enabled && adjustmentError(mod) && (
              <p className="form-error" role="alert">
                {adjustmentError(mod)}
              </p>
            )}
          </fieldset>
        ))}
        {adjustments.length >= 30 ? (
          <p>30件まで追加できます。</p>
        ) : (
          <div className="flex flex-wrap gap-2 mt-3">
            {MODIFIER_PRESETS.map(preset => (
              <button
                key={preset.name}
                type="button"
                className="outline-action text-sm"
                onClick={() => add(preset)}
              >
                {preset.name} {preset.amount}
                {preset.type === "percent" ? "%" : "円"}
              </button>
            ))}
            <button type="button" className="action-link" onClick={() => add()}>
              <Plus size={17} />
              項目を追加
            </button>
          </div>
        )}
      </div>
      <div className="flex gap-3">
        <DialogClose asChild>
          <button type="button" className="plain-action">
            キャンセル
          </button>
        </DialogClose>
        <button
          type="button"
          className="main-action flex-1"
          disabled={invalid}
          onClick={() => onApply({ settings, adjustments })}
        >
          設定を適用
        </button>
      </div>
    </>
  )
}
