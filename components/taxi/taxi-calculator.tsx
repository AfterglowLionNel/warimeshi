"use client"

import { useCallback, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Plus, RotateCcw, Undo2 } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { TaxiArt } from "@/components/layout/illustrations"
import { NumberField, Stepper } from "@/components/layout/controls"
import { amountError, fareErrors, adjustmentError, initialTaxi, kmError, taxiPayload, type TaxiDraft } from "./taxi-draft"
import { FareOptions } from "./fare-options"
import { StopFields } from "./stop-fields"
import { TaxiResults } from "./taxi-results"
import { useTaxiRecord } from "./use-taxi-record"
import "./taxi.css"

interface TaxiCalculatorProps {
  table?: { id: string; name: string; href: string; archived: boolean }
}

function resultHint(draft: TaxiDraft) {
  if (draft.estimate && (Object.keys(fareErrors(draft)).length || draft.adjustments.some(m => m.enabled && adjustmentError(m)))) {
    return "「料金設定・割増・割引」の入力を確認してください。"
  }
  if (!draft.estimate && !draft.meter) return draft.multiple ? "メーター料金と各区間の距離を入れると、支払額が出ます。" : "メーター料金を入れると、支払額が出ます。"
  if (!draft.estimate && amountError(draft.meter)) return "メーター料金を確認してください。"
  if (draft.multiple && !draft.estimate && amountError(draft.extra)) return "高速料金などの金額を確認してください。"
  if (draft.multiple) {
    const missing = draft.stops.findIndex(stop => !stop.km || kmError(stop.km))
    if (missing !== -1) return `${missing + 1}か所目までの距離を入力してください。`
    if (draft.stops.reduce((n, stop) => n + Number(stop.km), 0) > 10000) return "距離の合計は10,000kmまでです。"
  } else if (draft.estimate && (!draft.distance || kmError(draft.distance))) return "走行距離を入力してください。"
  return "合計が100,000,000円以内になるように、料金を確認してください。"
}

export function TaxiCalculator({ table }: TaxiCalculatorProps) {
  const [draft, setDraft] = useState(initialTaxi)
  const [undo, setUndo] = useState<TaxiDraft | null>(null)
  const load = useCallback((saved: TaxiDraft) => {
    setUndo(null)
    setDraft(saved)
  }, [])
  const record = useTaxiRecord(table?.id, load)
  const { estimate, multiple } = draft
  const calculation = taxiPayload(draft)

  function update(changes: Partial<TaxiDraft>) {
    setUndo(null)
    setDraft(prev => ({ ...prev, ...changes }))
  }

  return <>
    <SiteHeader active="/taxi" taxiHref={table && table.href + "/taxi"} />
    <main className="work-width taxi-tool">
      {table && <Link className="plain-action back-to-table" href={table.href + "#checkout"}>
        <ArrowLeft size={16} className="shrink-0" />{table.name}に戻る
      </Link>}
      <div className="calc-sheet">
        <div>
          <div className="page-heading"><h1>タクシー割り勘</h1><TaxiArt /></div>
          {record.reading && <p role="status" className="note mb-2">保存状態を確認中…</p>}
          <fieldset disabled={record.reading} aria-busy={record.reading} className="min-w-0">
            <legend className="sr-only">乗車情報</legend>
            <div className="text-tabs" role="group" aria-label="降りる場所">
              <button type="button" aria-pressed={!multiple} onClick={() => update({ multiple: false })}>同じ場所で降りる</button>
              <button type="button" aria-pressed={multiple} onClick={() => update({ multiple: true })}>途中で降りる</button>
            </div>
            <div className="flex items-center justify-between gap-2 mt-2">
              {estimate && multiple ? <h2 className="font-semibold">距離から概算</h2> :
                <label className="font-semibold" htmlFor={estimate ? "taxi-km" : "taxi-meter"}>{estimate ? "走行距離" : "メーター料金"}</label>}
              <button type="button" className="action-link" onClick={() => update({ estimate: !estimate })}>
                {estimate ? "メーター料金を入力" : "距離から概算"}
              </button>
            </div>
            {!estimate ? <NumberField id="taxi-meter" large maxLength={32} value={draft.meter}
              onChange={meter => update({ meter })} error={amountError(draft.meter)} /> :
              !multiple && <NumberField large id="taxi-km" inputMode="decimal" unit="km" maxLength={32}
                value={draft.distance} onChange={distance => update({ distance })} error={kmError(draft.distance)} />}
            {!multiple && <div className="fare-line mt-3">
              <span className="font-semibold">乗車人数</span>
              <Stepper label="乗車人数" value={draft.people} onChange={people => update({ people })} />
            </div>}
            {multiple && <>
              <div className="fare-line split-choice">
                <label htmlFor="taxi-split" className="font-semibold">割り方</label>
                <select id="taxi-split" className="straight-input" value={draft.split}
                  onChange={e => update({ split: e.target.value === "segment" ? "segment" : "distance" })}>
                  <option value="distance">乗った距離で割る</option>
                  <option value="segment">区間ごとに割る</option>
                </select>
              </div>
              <div className="taxi-origin">
                <label htmlFor="taxi-start">出発</label>
                <input id="taxi-start" value={draft.start} placeholder="出発地（任意）" maxLength={100} onChange={e => update({ start: e.target.value })} />
              </div>
              <StopFields stops={draft.stops} onChange={stops => update({ stops })} />
              {!estimate && <details className="fine-rule taxi-extras" key={estimate ? "distance" : "meter"}>
                <summary className="field-disclosure">
                  <Plus size={17} aria-hidden />高速料金などを追加
                  {!estimate && draft.extra && <span>{amountError(draft.extra) ? "金額を確認" : `+${Number(draft.extra).toLocaleString("ja-JP")}円`}</span>}
                </summary>
                  <label className="block mb-1 font-semibold" htmlFor="taxi-extra">全員で均等に割る追加料金</label>
                  <NumberField id="taxi-extra" maxLength={32} value={draft.extra} onChange={extra => update({ extra })} error={amountError(draft.extra)} />
                  <p className="line-note mb-4">メーターに含まれない高速料金などを加えます。</p>
              </details>}
            </>}
            {estimate && <FareOptions draft={draft} update={update} />}
          </fieldset>
          <button type="button" className="plain-action taxi-clear" disabled={record.reading || record.saving}
            onClick={() => { setDraft(undo ?? initialTaxi()); setUndo(undo ? null : draft) }}>
            {undo ? <><Undo2 size={16} />元に戻す</> : <><RotateCcw size={16} />入力を消す</>}
          </button>
        </div>
        <TaxiResults draft={draft} calculation={calculation} record={record} table={table} onPayee={payee => update({ payee })}
          hint={calculation ? "" : resultHint(draft)} />
      </div>
      <details className="calc-help">
        <summary>途中で降りるときの割り方</summary>
        <p>降りる順に、前の場所からの距離と、そこで降りる人数を入れます。たとえば2人で3,200円、1人目は2kmで降りて、もう1人はそこから3km乗ったとします。</p>
        <h2 className="font-semibold">乗った距離で割る</h2>
        <p>2人が乗った距離は2kmと5km。2対5で分けるので、914円と2,286円です。</p>
        <h2 className="font-semibold">区間ごとに割る</h2>
        <p>最初の2km分の1,280円を2人で割り、残りの1,920円は最後まで乗った人が払います。負担額は640円と2,560円です。</p>
        {!table && <p className="note">この画面の計算は保存されません。<Link className="underline" href="/group">グループのテーブル</Link>からタクシーを開くと、参加者と計算を共有できます。</p>}
      </details>
    </main>
  </>
}
