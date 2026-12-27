"use client"

import { useState } from "react"
import { Dices, X } from "lucide-react"
import { NumberField, Stepper, CopyAction, Yen } from "@/components/layout/controls"
import {
  useFunAdjustmentRoulette,
  type RouletteAdjustmentType,
} from "@/components/group/use-fun-adjustment-roulette"
import { type FunAdjustment } from "@/lib/utils/bill-adjustments"
import { CALC_AMOUNT_MAX, CALC_PERSON_MAX, type readCalculatorInput } from "@/lib/utils/calc-input"
import { formatYen } from "@/lib/utils/format"
import { quickSplit, type Participant, type Weight } from "@/lib/utils/quick-split"
import styles from "./calculator.module.css"

const weights: [Weight, string][] = [
  ["less", "少なめ"],
  ["normal", "普通"],
  ["more", "多め"],
]
const options: [RouletteAdjustmentType, string][] = [
  ["remainder_roulette", "100円未満の端数を払う人"],
  ["lucky_discount", "最大500円引きになる人"],
  ["full_burden_roulette", "全額を払う人"],
]

export function SplitCalculator({ initial }: { initial: ReturnType<typeof readCalculatorInput> }) {
  const [amount, setAmount] = useState(initial.amount)
  const [initialError, setInitialError] = useState(initial.error)
  const [count, setCount] = useState(initial.personCount)
  const [drafts, setDrafts] = useState<Participant[]>(() =>
    Array.from({ length: CALC_PERSON_MAX }, () => ({ name: "", weight: "normal" })),
  )
  const [weighted, setWeighted] = useState(false)
  const [showNames, setShowNames] = useState(false)
  const [adjustment, setAdjustment] = useState<FunAdjustment>({ type: "none" })
  const [choice, setChoice] = useState<RouletteAdjustmentType>("remainder_roulette")

  const people = drafts
    .slice(0, count)
    .map(person => (weighted || showNames ? person : { ...person, name: "" }))
  const members = people.map((person, i) => ({
    id: String(i),
    display_name: person.name.trim() || `${i + 1}人目`,
  }))
  const {
    spinningAdjustmentType: spinning,
    roulettePreviewMemberId,
    runRandomFunAdjustment,
    finishRoulette,
    cancelRoulette,
  } = useFunAdjustmentRoulette({ members, exemptMemberId: null, onResult: setAdjustment })
  const total = Number(amount)
  const error =
    initialError ||
    (amount && (!/^\d+$/.test(amount) || total > CALC_AMOUNT_MAX)
      ? "金額は0〜99,999,999円の整数で入力してください。"
      : "")
  const result = !amount || error ? null : quickSplit(total, people, weighted, adjustment)
  const individual = result && !result.groups.length
  const canDraw = !!result && total > 0 && count > 1

  function resetDraw() {
    setInitialError(null)
    setAdjustment({ type: "none" })
    cancelRoulette()
  }
  function changePerson(index: number, patch: Partial<Participant>) {
    if (patch.weight) resetDraw()
    setDrafts(prev => prev.map((person, i) => (i === index ? { ...person, ...patch } : person)))
  }

  return (
    <div className="calc-sheet">
      <fieldset className={`${styles.form} min-w-0 space-y-5`} disabled={!!spinning}>
        <div>
          <label className="block font-semibold mb-2" htmlFor="calc-amount">
            合計金額
          </label>
          <NumberField
            large
            id="calc-amount"
            placeholder="0"
            inputMode="numeric"
            autoComplete="off"
            value={amount}
            error={error}
            onChange={next => {
              setAmount(next)
              resetDraw()
            }}
          />
        </div>
        <div className="flex items-center justify-between flex-wrap gap-x-2">
          <span className="font-semibold">人数</span>
          <Stepper
            label="人数"
            value={count}
            max={CALC_PERSON_MAX}
            onChange={next => {
              setCount(next)
              resetDraw()
            }}
          />
        </div>
        <div>
          <div role="group" aria-label="割り方" className="text-tabs">
            <button
              type="button"
              aria-pressed={!weighted}
              onClick={() => {
                if (weighted) {
                  setWeighted(false)
                  resetDraw()
                }
              }}
            >
              均等に割る
            </button>
            <button
              type="button"
              aria-pressed={weighted}
              onClick={() => {
                if (!weighted) {
                  setWeighted(true)
                  resetDraw()
                }
              }}
            >
              差をつける
            </button>
          </div>
          {weighted ? (
            <p className="line-note py-2">少なめは普通の半分、多めは1.5倍です。</p>
          ) : (
            <label className="inline-flex items-center gap-2 min-h-12 cursor-pointer text-[15px]">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={showNames}
                onChange={e => setShowNames(e.target.checked)}
              />
              名前を付ける
            </label>
          )}
          {(weighted || showNames) && (
            <ol className="grid gap-2">
              {people.map((person, index) => (
                <li key={index} className={styles.person}>
                  <input
                    aria-label={`${index + 1}人目の名前`}
                    value={person.name}
                    maxLength={50}
                    className="straight-input"
                    placeholder={`${index + 1}人目`}
                    onChange={e => changePerson(index, { name: e.target.value })}
                  />
                  {weighted && (
                    <div
                      className={styles.ratios}
                      role="group"
                      aria-label={members[index].display_name + "の負担"}
                    >
                      {weights.map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={person.weight === key}
                          onClick={() => changePerson(index, { weight: key })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </fieldset>
      <div className={`calculation-summary ${styles.summary}`}>
        <section
          aria-label="割り勘の結果"
          aria-live="polite"
          className={`receipt ${styles.result}`}
        >
          <div className="receipt-row">
            <h2 className="font-semibold">{individual ? "各自の負担" : "1人あたり"}</h2>
            <span className="text-sm">
              {result && `合計 ${formatYen(total)} ・ `}
              {count}人
            </span>
          </div>
          <div className="receipt-line">
            {!result ? (
              <p className={styles.empty}>
                {error ? "金額を確認してください" : "合計金額を入れると計算します"}
              </p>
            ) : individual ? (
              result.rows.map((row, i) => (
                <p key={i} className={styles.share}>
                  <span>{row.name}</span>
                  <Yen amount={row.amount} />
                </p>
              ))
            ) : (
              result.groups.map(group => (
                <div key={group.amount} className={styles.group}>
                  <Yen amount={group.amount} />
                  {result.groups.length > 1 && <span>× {group.count}人</span>}
                </div>
              ))
            )}
          </div>
          {result?.note && <p className="receipt-line font-semibold">{result.note}</p>}
        </section>
        <div>
          <CopyAction
            text={result?.text ?? ""}
            label="結果をコピー"
            className="main-action w-full"
            disabled={!result || !!spinning}
          />
          <p className="line-note text-center">この画面の入力は保存されません。</p>
        </div>
        <section className="fine-rule pt-4" aria-label="ルーレット">
          <div className="flex items-center justify-between flex-wrap gap-x-2 mb-2">
            <h2 className="font-semibold flex items-center gap-2">
              <Dices size={19} aria-hidden />
              ルーレット
            </h2>
            {adjustment.type !== "none" && !spinning && (
              <button type="button" className="action-link" onClick={resetDraw}>
                <X size={16} aria-hidden />
                抽選を解除
              </button>
            )}
          </div>
          <div className={styles.draw}>
            <select
              aria-label="抽選で決めること"
              className="straight-input"
              disabled={!!spinning}
              value={choice}
              onChange={e => setChoice(e.target.value as RouletteAdjustmentType)}
            >
              {options.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="outline-action"
              disabled={!canDraw || !!spinning}
              onClick={() => runRandomFunAdjustment(choice)}
            >
              抽選
            </button>
          </div>
          {spinning ? (
            <div className="mt-2">
              <span role="status">抽選中…</span>{" "}
              <strong aria-hidden>{members[Number(roulettePreviewMemberId)]?.display_name}</strong>
              <div className="flex gap-5 flex-wrap">
                <button type="button" className="action-link" onClick={finishRoulette}>
                  すぐに結果を見る
                </button>
                <button type="button" className="plain-action" onClick={cancelRoulette}>
                  抽選をやめる
                </button>
              </div>
            </div>
          ) : (
            count === 1 && <p className="line-note">2人以上で抽選できます。</p>
          )}
        </section>
      </div>
    </div>
  )
}
