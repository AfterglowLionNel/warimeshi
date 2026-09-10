"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Minus, Plus, Copy, Check, Sparkles, X, ChevronDown } from "lucide-react"
import { toast } from "sonner"
import styles from "./calculator.module.css"
import { CALC_AMOUNT_MAX, CALC_PERSON_MIN, CALC_PERSON_MAX } from "@/lib/utils/calc-input"
import {
  useFunAdjustmentRoulette,
  type RouletteResult,
} from "@/components/group/use-fun-adjustment-roulette"

const PERSON_MIN = CALC_PERSON_MIN
const PERSON_MAX = CALC_PERSON_MAX
const AMOUNT_MAX = CALC_AMOUNT_MAX

type SplitMode = "equal" | "weighted"
type WeightTier = "less" | "normal" | "more"

const WEIGHT_MULTIPLIERS: Record<WeightTier, number> = {
  less: 0.5,
  normal: 1.0,
  more: 1.5,
}

type FunAdjustment =
  | { type: "none" }
  | { type: "remainder_roulette"; targetId: string }
  | { type: "lucky_discount"; targetId: string; amount: number }
  | { type: "full_burden_roulette"; targetId: string }

type Person = { id: string; name: string }


function clampPersonCount(n: number) {
  if (!Number.isFinite(n)) return PERSON_MIN
  return Math.min(PERSON_MAX, Math.max(PERSON_MIN, Math.floor(n)))
}

function distributeAmount(
  amounts: Record<string, number>,
  ids: string[],
  amount: number,
) {
  if (amount <= 0 || ids.length === 0) return
  const base = Math.floor(amount / ids.length)
  let remainder = amount - base * ids.length
  for (const id of ids) {
    amounts[id] = (amounts[id] || 0) + base + (remainder > 0 ? 1 : 0)
    if (remainder > 0) remainder -= 1
  }
}

function PersonStepper({
  value,
  onChange,
}: {
  value: number
  onChange: (next: number) => void
}) {
  return (
    <div className={styles.stepper} role="group" aria-label="人数の変更">
      <button
        type="button"
        onClick={() => onChange(clampPersonCount(value - 1))}
        disabled={value <= PERSON_MIN}
        className="inline-flex h-12 w-12 items-center justify-center text-[var(--wm-ink-2)] transition active:bg-[var(--wm-surface)] disabled:opacity-30"
        aria-label="人数を1人減らす"
      >
        <Minus aria-hidden="true" className="h-5 w-5" />
      </button>
      <select id="calc-people" name="people" value={value} onChange={(event) => onChange(Number(event.target.value))} className="wm-num min-h-12 min-w-20 border-x border-[var(--wm-line)] bg-card px-2 text-base font-semibold text-foreground" autoComplete="off">
        {Array.from({ length: PERSON_MAX }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}人</option>)}
      </select>
      <button
        type="button"
        onClick={() => onChange(clampPersonCount(value + 1))}
        disabled={value >= PERSON_MAX}
        className="inline-flex h-12 w-12 items-center justify-center text-[var(--wm-ink-2)] transition active:bg-[var(--wm-surface)] disabled:opacity-30"
        aria-label="人数を1人増やす"
      >
        <Plus aria-hidden="true" className="h-5 w-5" />
      </button>
    </div>
  )
}

let _personIdSeq = 0
function makePerson(): Person {
  _personIdSeq += 1
  return { id: `p-${Date.now()}-${_personIdSeq}`, name: "" }
}

export function SplitCalculator({ initialAmount = "", initialPersonCount = 2 }: { initialAmount?: string; initialPersonCount?: number }) {
  const [amount, setAmount] = useState(initialAmount)
  const [allPersons, setPersons] = useState<Person[]>(() => Array.from({ length: PERSON_MAX }, makePerson))
  const [personCount, setActivePersonCount] = useState(() => clampPersonCount(initialPersonCount))
  const persons = useMemo(() => allPersons.slice(0, personCount), [allPersons, personCount])
  const [showNamesEditor, setShowNamesEditor] = useState(false)
  const [splitMode, setSplitMode] = useState<SplitMode>("equal")
  const [weights, setWeights] = useState<Record<string, WeightTier>>({})
  const [funAdjustment, setFunAdjustment] = useState<FunAdjustment>({ type: "none" })
  const [showFun, setShowFun] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const [showCopyText, setShowCopyText] = useState(false)
  const copyTextRef = useRef<HTMLTextAreaElement>(null)
  const copyResetRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const displayNameFor = useCallback(
    (p: Person, idx: number) => p.name.trim() || `${idx + 1}人目`,
    [],
  )

  const setPersonCount = (next: number) => {
    // 人数を戻したとき、入力済みの名前と比率も復元する。計算対象はpersonsだけ。
    setActivePersonCount(clampPersonCount(next))
  }

  // ターゲットが存在しなくなったら funAdjustment を解除
  useEffect(() => {
    if (funAdjustment.type === "none") return
    if (!persons.some((p) => p.id === funAdjustment.targetId)) {
      setFunAdjustment({ type: "none" })
    }
  }, [persons, funAdjustment])

  // 「金額に差をつける」が ON のときは名前編集を自動展開 (操作対象が見えるように)
  useEffect(() => {
    if (splitMode === "weighted") setShowNamesEditor(true)
  }, [splitMode])

  const memberColorMap = useMemo(() => {
    const map: Record<string, string> = {}
    persons.forEach((p) => {
      map[p.id] = "var(--wm-surface)"
    })
    return map
  }, [persons])

  // useFunAdjustmentRoulette は { id, display_name } さえあれば動く
  const virtualMembers = useMemo(
    () => persons.map((p, i) => ({ id: p.id, display_name: displayNameFor(p, i) })),
    [persons, displayNameFor],
  )

  const handleRouletteResult = useCallback((result: RouletteResult) => {
    if (result.type === "lucky_discount") {
      setFunAdjustment({ type: "lucky_discount", targetId: result.targetMemberId, amount: result.amount || 500 })
    } else if (result.type === "remainder_roulette") {
      setFunAdjustment({ type: "remainder_roulette", targetId: result.targetMemberId })
    } else if (result.type === "full_burden_roulette") {
      setFunAdjustment({ type: "full_burden_roulette", targetId: result.targetMemberId })
    }
  }, [])

  const {
    spinningAdjustmentType,
    roulettePreviewMemberId,
    roulettePreviewSlotIndex,
    rouletteOffset,
    rouletteConfettiBurst,
    rouletteCandidates,
    rouletteMembers,
    runRandomFunAdjustment,
  } = useFunAdjustmentRoulette({
    members: virtualMembers,
    exemptMemberId: null,
    onResult: handleRouletteResult,
  })

  const total = Number(amount)
  const validTotal = /^\d+$/.test(amount) && Number.isSafeInteger(total) && total >= 0 && total <= AMOUNT_MAX
  const amountError = amount !== "" && !validTotal
    ? `0〜${AMOUNT_MAX.toLocaleString()}円の整数を入力してください`
    : null

  const result = useMemo(() => {
    if (!validTotal) return null
    const memberIds = persons.map((p) => p.id)
    if (memberIds.length === 0) return null

    const amounts: Record<string, number> = {}
    memberIds.forEach((id) => (amounts[id] = 0))

    // 1) 初期割り当て
    if (splitMode === "weighted") {
      // 多め=1.5 / 普通=1.0 / 少なめ=0.5 の比率で配分
      const tiers = memberIds.map((id) => weights[id] || "normal")
      const totalWeight = tiers.reduce((sum, t) => sum + WEIGHT_MULTIPLIERS[t], 0)
      if (totalWeight <= 0) {
        // 全員少なめ&0 等の異常系: 均等にフォールバック
        distributeAmount(amounts, memberIds, total)
      } else {
        const raw = memberIds.map((id, i) => ({
          id,
          index: i,
          rawAmount: (total * WEIGHT_MULTIPLIERS[tiers[i]]) / totalWeight,
        }))
        let assigned = 0
        for (const r of raw) {
          const v = Math.floor(r.rawAmount)
          amounts[r.id] = v
          assigned += v
        }
        // 端数を小数部の大きい順に +1 円ずつ配る
        let remainder = total - assigned
        const order = [...raw].sort((a, b) => {
          const fa = a.rawAmount - Math.floor(a.rawAmount)
          const fb = b.rawAmount - Math.floor(b.rawAmount)
          return fb - fa || a.index - b.index
        })
        for (const r of order) {
          if (remainder <= 0) break
          amounts[r.id] += 1
          remainder -= 1
        }
      }
    } else {
      distributeAmount(amounts, memberIds, total)
    }

    // 2) お楽しみ調整
    if (funAdjustment.type === "full_burden_roulette") {
      const burdenTotal = memberIds.reduce((sum, id) => sum + (amounts[id] || 0), 0)
      memberIds.forEach((id) => {
        amounts[id] = id === funAdjustment.targetId ? burdenTotal : 0
      })
    } else if (funAdjustment.type === "remainder_roulette") {
      const unit = 100
      let carried = 0
      for (const id of memberIds) {
        if (id === funAdjustment.targetId) continue
        const current = amounts[id] || 0
        const rounded = Math.floor(current / unit) * unit
        amounts[id] = rounded
        carried += current - rounded
      }
      amounts[funAdjustment.targetId] = (amounts[funAdjustment.targetId] || 0) + carried
    } else if (funAdjustment.type === "lucky_discount") {
      const want = funAdjustment.amount
      const current = amounts[funAdjustment.targetId] || 0
      const discount = Math.min(want, Math.max(0, current))
      if (discount > 0) {
        amounts[funAdjustment.targetId] = current - discount
        const recipients = memberIds.filter((id) => id !== funAdjustment.targetId)
        distributeAmount(amounts, recipients, discount)
      }
    }

    const collected = memberIds.reduce((sum, id) => sum + (amounts[id] || 0), 0)
    return { amounts, collected }
  }, [validTotal, total, persons, funAdjustment, splitMode, weights])

  const breakdown = useMemo(() => {
    if (!result) return null
    return persons.map((p, i) => ({
      ...p,
      displayName: displayNameFor(p, i),
      amount: result.amounts[p.id] || 0,
      isTarget: funAdjustment.type !== "none" && (funAdjustment as { targetId?: string }).targetId === p.id,
    }))
  }, [result, persons, funAdjustment, displayNameFor])

  const targetPerson = useMemo(() => {
    if (funAdjustment.type === "none") return null
    return persons.find((p) => p.id === (funAdjustment as { targetId: string }).targetId) || null
  }, [funAdjustment, persons])

  const funSummary = useMemo(() => {
    if (funAdjustment.type === "none" || !targetPerson) return null
    const name = displayNameFor(
      targetPerson,
      persons.findIndex((p) => p.id === targetPerson.id),
    )
    if (funAdjustment.type === "remainder_roulette") return `${name} が100円未満の端数を担当`
    if (funAdjustment.type === "lucky_discount") return `${name} が最大500円引き（担当額まで）`
    return `${name} が全額担当`
  }, [funAdjustment, targetPerson, displayNameFor, persons])

  const spinningLabel =
    spinningAdjustmentType === "remainder_roulette"
      ? "端数だけルーレット"
      : spinningAdjustmentType === "lucky_discount"
      ? "1人だけ最大500円引き"
      : spinningAdjustmentType === "full_burden_roulette"
      ? "全額負担ルーレット"
      : ""

  const resultLabel =
    funAdjustment.type === "remainder_roulette"
      ? "が100円未満の端数を担当"
      : funAdjustment.type === "lucky_discount"
      ? "が最大500円引き（担当額まで）"
      : funAdjustment.type === "full_burden_roulette"
      ? "が全額担当"
      : ""

  const roulettePreview = roulettePreviewMemberId
    ? virtualMembers.find((m) => m.id === roulettePreviewMemberId)
    : null

  const shareText = (() => {
    if (!result || !breakdown) return ""
    const hasCustom = persons.some((p) => p.name.trim() !== "")
    const lines: string[] = []
    lines.push(`合計 ¥${total.toLocaleString()} を ${personCount} 人で割り勘`)
    if (funSummary) lines.push(`★ ${funSummary}`)
    if (hasCustom || splitMode === "weighted" || funAdjustment.type !== "none" || new Set(breakdown.map(b => b.amount)).size > 1) {
      breakdown.forEach((b) => {
        lines.push(`${b.displayName}: ¥${b.amount.toLocaleString()}${b.isTarget ? " ★" : ""}`)
      })
    } else {
      const per = breakdown[0]?.amount ?? 0
      lines.push(`1人あたり ¥${per.toLocaleString()}`)
    }
    return lines.join("\n")
  })()

  const handleCopy = async () => {
    if (!shareText) return
    try {
      await navigator.clipboard.writeText(shareText)
      setCopied(true)
      setCopyError(false)
      toast.success("結果をコピーしました", { id: "calc-copy" })
      if (copyResetRef.current) clearTimeout(copyResetRef.current)
      copyResetRef.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopyError(true)
      setShowCopyText(true)
      toast.error("コピーできませんでした。表示されたテキストを選択してコピーしてください。", { id: "calc-copy" })
    }
  }

  useEffect(() => {
    if (showCopyText) {
      copyTextRef.current?.focus()
      copyTextRef.current?.select()
    }
  }, [showCopyText])

  const hasCustomNames = persons.some((p) => p.name.trim() !== "")
  const hasAdjustment = funAdjustment.type !== "none"
  const isWeighted = splitMode === "weighted"
  const showBreakdown = hasCustomNames || hasAdjustment || isWeighted
  const equalAmounts = breakdown
    ? Array.from(new Set(breakdown.map((person) => person.amount))).sort((a, b) => a - b)
    : []

  useEffect(() => {
    setCopied(false)
    return () => { if (copyResetRef.current) clearTimeout(copyResetRef.current) }
  }, [amount, persons, splitMode, weights, funAdjustment])

  return (
    <div className={styles.calculator}>
      <section aria-label="金額と人数" className={styles.fields}>
        <div className={styles.amountRow}>
          <Label htmlFor="calc-amount" className="text-base font-semibold">合計金額</Label>
          <div className={styles.amountInput}>
            <Input
              id="calc-amount"
              name="amount"
              aria-label="合計金額（円）"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={Boolean(amountError)}
              aria-describedby={amountError ? "calc-amount-hint calc-amount-error" : "calc-amount-hint"}
              placeholder="例：12800"
              className="wm-num h-14 border-[var(--wm-ink-3)] pr-12 text-right text-2xl font-semibold md:text-2xl"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <span aria-hidden="true" className={styles.unit}>円</span>
          </div>
          <p id="calc-amount-hint" className="sr-only">0〜99,999,999円で入力できます。</p>
          {amountError && <p id="calc-amount-error" role="alert" className={styles.error}>{amountError}</p>}
        </div>
        <div className={styles.peopleRow}>
          <Label htmlFor="calc-people" className="text-base font-semibold">人数</Label>
          <PersonStepper value={personCount} onChange={setPersonCount} />
        </div>
      </section>

      <section id="calc-result" tabIndex={-1} aria-label="計算結果" className={styles.result}>
        <p role="status" className="sr-only">
          {result && breakdown ? `合計${total.toLocaleString()}円、${personCount}人。1人あたり${equalAmounts[0].toLocaleString()}${equalAmounts.length > 1 ? `〜${equalAmounts[equalAmounts.length - 1].toLocaleString()}` : ""}円です。${funSummary || ""}` : "金額を入力すると結果が表示されます。"}
        </p>
        {result && breakdown ? (
          <>
            <div className={styles.resultPanel}>
              <h2 className={styles.resultHeading}>{showBreakdown ? "1人ごとの支払い" : "1人あたりの支払い"}</h2>
              {!showBreakdown ? (
                <ul className={`wm-num ${styles.equalPayments}`}>
                  {[...equalAmounts].reverse().map((value) => (
                    <li key={value} className={styles.equalPayment}>
                      <span className={styles.paymentAmount}>{value.toLocaleString()}<span className={styles.paymentUnit}>円</span></span>
                      <span className={styles.paymentCount}>× {breakdown.filter((person) => person.amount === value).length}人</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <dl className={styles.payments}>
                  {breakdown.map((b) => (
                    <div key={b.id} className={styles.payment}>
                      <dt className="min-w-0 break-words text-base [overflow-wrap:anywhere]">{b.displayName}{b.isTarget && <span className="ml-2 text-sm">（調整）</span>}</dt>
                      <dd className="wm-num shrink-0 text-xl font-semibold">¥{b.amount.toLocaleString()}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {funSummary && <p className="mt-3 break-words text-sm leading-relaxed">{funSummary}</p>}
              <Button type="button" onClick={handleCopy} className={styles.copyButton}>
                {copied ? <Check aria-hidden="true" className="h-4 w-4" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
                {copied ? "コピーしました" : "結果をコピーする"}
              </Button>
            </div>
            <p className={styles.saveNote}>入力は保存されません。結果を残すにはコピーしてください。</p>
            <button type="button" aria-expanded={showCopyText} aria-controls="calc-copy-text" onClick={() => setShowCopyText((open) => !open)} className={styles.manualCopy}>
              {showCopyText ? "コピーテキストを閉じる" : "コピーできない場合"}
            </button>
            {showCopyText && (
              <div id="calc-copy-text" className="space-y-2">
                {copyError && <p role="alert" className="text-sm leading-relaxed text-destructive">自動でコピーできませんでした。下のテキストを選択してコピーしてください。</p>}
                <Label htmlFor="calc-share-text" className="text-sm">共有する結果</Label>
                <textarea ref={copyTextRef} id="calc-share-text" name="calculation-result" readOnly value={shareText} rows={Math.min(8, shareText.split("\n").length + 1)} className="w-full rounded-lg border border-[var(--wm-ink-3)] bg-card p-3 text-base leading-relaxed" onFocus={(event) => event.currentTarget.select()} />
              </div>
            )}
          </>
        ) : (
          <div className={styles.empty}>
            <h2 className="text-base font-semibold">{amountError ? "金額を修正すると計算できます" : "ここに計算結果が表示されます"}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--wm-ink-2)]">金額と人数に合わせて自動で計算します。結果はコピーして共有できます。</p>
          </div>
        )}
      </section>

      <section className={styles.options} aria-labelledby="calc-options-heading">
        <h2 id="calc-options-heading">
          <button type="button" onClick={() => setShowNamesEditor((open) => !open)} aria-expanded={showNamesEditor} aria-controls="calc-participants" className={styles.optionsButton}>
            <span>名前・割り方を変更する</span>
            <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 transition-transform ${showNamesEditor ? "rotate-180" : ""}`} />
          </button>
        </h2>
        <p className={styles.optionSummary}>{isWeighted ? "多め・普通・少なめで配分しています。" : "全員で均等に割っています。"}{hasCustomNames ? "名前は入力済みです。" : "名前の入力は任意です。"}</p>
        {showNamesEditor && (
          <div id="calc-participants" className="mt-5 space-y-5">
            <fieldset>
              <legend className="mb-2 text-base font-semibold">割り方</legend>
              <div className="grid grid-cols-2 gap-2">
                {(["equal", "weighted"] as const).map((mode) => (
                  <button key={mode} type="button" onClick={() => setSplitMode(mode)} aria-pressed={splitMode === mode} className={`min-h-12 rounded-lg border px-3 py-2 text-base font-semibold transition-colors ${splitMode === mode ? "border-[var(--wm-accent)] bg-[var(--wm-accent-soft)] text-[var(--wm-accent-pressed)]" : "border-[var(--wm-line)] bg-card text-[var(--wm-ink-2)] hover:bg-[var(--wm-surface)]"}`}>
                    {mode === "equal" ? "均等に割る" : "金額に差をつける"}
                  </button>
                ))}
              </div>
              {isWeighted && <p className="mt-2 text-sm leading-relaxed text-[var(--wm-ink-2)]">多めは1.5倍、普通は1倍、少なめは0.5倍の比率で分けます。</p>}
            </fieldset>
            <div className="grid gap-4 md:grid-cols-2">
              {persons.map((p, i) => {
                const weight = weights[p.id] || "normal"
                return (
                  <div key={p.id} className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Label htmlFor={`calc-person-${p.id}`} className="text-base">{i + 1}人目の名前 <span className="text-sm text-[var(--wm-ink-3)]">（任意）</span></Label>
                      {result && <span className="wm-num text-base font-semibold">¥{result.amounts[p.id].toLocaleString()}</span>}
                    </div>
                    <Input id={`calc-person-${p.id}`} name={`person-${i + 1}`} aria-label={`${i + 1}人目の名前（任意）`} autoComplete="off" className="h-12 border-[var(--wm-ink-3)] text-base md:text-base" placeholder={`例：${i === 0 ? "たかし" : "はなこ"}`} value={p.name} onChange={(e) => { const value = e.target.value; setPersons((prev) => prev.map((person) => person.id === p.id ? { ...person, name: value } : person)) }} maxLength={20} />
                    {isWeighted && (
                      <div role="group" aria-label={`${displayNameFor(p, i)}の配分`} className="flex gap-2">
                        {(["less", "normal", "more"] as const).map((tier) => (
                          <button key={tier} type="button" aria-pressed={weight === tier} onClick={() => setWeights((prev) => ({ ...prev, [p.id]: tier }))} className={`min-h-11 flex-1 rounded-lg border px-2 py-2 text-sm font-semibold transition-colors ${weight === tier ? "border-[var(--wm-accent)] bg-[var(--wm-accent-soft)] text-[var(--wm-accent-pressed)]" : "border-[var(--wm-line)] bg-card text-[var(--wm-ink-2)] hover:bg-[var(--wm-surface)]"}`}>
                            {tier === "more" ? "多め" : tier === "less" ? "少なめ" : "普通"}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <a href="#calc-result" className="inline-flex min-h-11 items-center text-base text-[var(--wm-accent-pressed)] underline underline-offset-4">結果とコピーに戻る</a>
          </div>
        )}
      </section>
      {/* お楽しみ調整 */}
      <div className={styles.fun}>
        <button
          type="button"
          onClick={() => setShowFun((v) => !v)}
          aria-expanded={showFun}
          aria-controls="calc-fun-adjustments"
          className={`${styles.optionsButton} flex-wrap`}
        >
          <span className="flex items-center gap-1.5 text-base font-semibold text-foreground">
            お楽しみ調整
            <span className="font-normal text-[var(--wm-ink-3)]">（任意）</span>
          </span>
          <span className="text-sm text-[var(--wm-ink-3)]">
            {showFun ? "閉じる" : funSummary || "ルーレットを試す"}
          </span>
        </button>

        {showFun && (
          <div id="calc-fun-adjustments" className="mt-3 space-y-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                disabled={!validTotal || spinningAdjustmentType !== null || rouletteCandidates.length < 2}
                onClick={() => runRandomFunAdjustment("remainder_roulette")}
                className={`rounded-[10px] border bg-card p-3 text-left transition hover:bg-[var(--wm-surface)] disabled:cursor-not-allowed disabled:opacity-60 ${
                  funAdjustment.type === "remainder_roulette" ? "border-[var(--wm-accent)] ring-1 ring-[var(--wm-accent)]" : "border-[var(--wm-line)]"
                }`}
              >
                <span className="block text-sm font-semibold">端数だけルーレット</span>
                <span className="mt-1 block text-sm text-[var(--wm-ink-3)]">100円未満を1人に寄せる</span>
              </button>
              <button
                type="button"
                disabled={!validTotal || spinningAdjustmentType !== null || rouletteCandidates.length < 2}
                onClick={() => runRandomFunAdjustment("lucky_discount")}
                className={`rounded-[10px] border bg-card p-3 text-left transition hover:bg-[var(--wm-surface)] disabled:cursor-not-allowed disabled:opacity-60 ${
                  funAdjustment.type === "lucky_discount" ? "border-[var(--wm-accent)] ring-1 ring-[var(--wm-accent)]" : "border-[var(--wm-line)]"
                }`}
              >
                <span className="block text-sm font-semibold">1人だけ最大500円引き</span>
                <span className="mt-1 block text-sm text-[var(--wm-ink-3)]">担当額まで割引し、ほかの人で分担</span>
              </button>
              <button
                type="button"
                disabled={!validTotal || spinningAdjustmentType !== null || rouletteCandidates.length < 1}
                onClick={() => runRandomFunAdjustment("full_burden_roulette")}
                className={`rounded-[10px] border bg-card p-3 text-left transition hover:bg-[var(--wm-surface)] disabled:cursor-not-allowed disabled:opacity-60 ${
                  funAdjustment.type === "full_burden_roulette" ? "border-[var(--wm-accent)] ring-1 ring-[var(--wm-accent)]" : "border-[var(--wm-line)]"
                }`}
              >
                <span className="block text-sm font-semibold">全額負担ルーレット</span>
                <span className="mt-1 block text-sm text-[var(--wm-ink-3)]">止まった人が全額担当</span>
              </button>
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={funAdjustment.type === "none" || spinningAdjustmentType !== null}
                onClick={() => setFunAdjustment({ type: "none" })}
              >
                <X aria-hidden="true" className="mr-1 h-4 w-4" />
                解除
              </Button>
            </div>

            {/* ルーレット演出 */}
            {spinningAdjustmentType && rouletteMembers.length > 0 && (
              <div className="wm-roulette-stage space-y-3 rounded-lg p-3" aria-label="抽選中">
                <div className="relative z-10 flex items-center justify-between gap-2 text-sm">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                    <Sparkles aria-hidden="true" className="h-4 w-4 text-[#F2C14E]" />
                    {spinningLabel}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
                    {roulettePreview && (
                      <span className="hidden max-w-[8rem] truncate rounded-full border border-white/15 bg-white/10 px-2 py-1 text-sm font-bold text-white/80 sm:inline-flex">
                        {roulettePreview.display_name}
                      </span>
                    )}
                    <span className="rounded-full border border-white/15 bg-white/10 px-2 py-1 text-sm font-bold text-white/80">
                      抽選中
                    </span>
                  </div>
                </div>
                <div className="wm-roulette-window relative z-10 overflow-hidden rounded-lg py-8" aria-hidden="true">
                  <div
                    className="wm-roulette-marker pointer-events-none absolute inset-y-2 left-1/2 z-30 w-[2px] -translate-x-1/2 rounded-full bg-[#F2C14E]"
                    style={{ boxShadow: "0 0 10px rgba(242, 193, 78, 0.85), 0 0 18px rgba(242, 193, 78, 0.45)" }}
                    aria-hidden="true"
                  />
                  <div
                    className="flex will-change-transform"
                    style={{ transform: `translateX(calc(50% - ${rouletteOffset}px))` }}
                  >
                    {rouletteMembers.map((member, index) => {
                      const isPreview = roulettePreviewSlotIndex === index
                      return (
                        <span
                          key={`${member.id}-${index}`}
                          className={`wm-roulette-item mx-1 flex h-14 w-[120px] shrink-0 items-center justify-center truncate rounded-full border px-3 text-center text-xs font-black shadow-sm transition-transform duration-75 ${
                            isPreview ? "is-active border-[#F2C14E] text-foreground" : "border-white/30 text-foreground"
                          }`}
                          style={{ backgroundColor: memberColorMap[member.id] || "var(--wm-card)" }}
                        >
                          {member.display_name}
                        </span>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ルーレット結果 */}
            {!spinningAdjustmentType && funSummary && targetPerson && (
              <div role="status" className="wm-roulette-result relative flex flex-col gap-2 overflow-hidden rounded-lg bg-background px-3 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                {rouletteConfettiBurst && (
                  <div className="wm-roulette-confetti" aria-hidden="true">
                    {Array.from({ length: 22 }).map((_, index) => (
                      <span
                        key={index}
                        style={{
                          left: `${4 + ((index * 17) % 92)}%`,
                          animationDelay: `${(index % 7) * 0.06}s`,
                          backgroundColor: ["#F2C14E", "#E56B4D", "#78A161", "#6F8AAA"][index % 4],
                        }}
                      />
                    ))}
                  </div>
                )}
                <span className="relative z-10 flex min-w-0 flex-wrap items-center gap-1.5 font-medium">
                  <Sparkles aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--wm-accent)]" />
                  <span
                    className="max-w-full rounded-full px-2.5 py-1 text-xs font-black text-foreground sm:max-w-[9rem] sm:truncate"
                    style={{ backgroundColor: memberColorMap[targetPerson.id] || "var(--wm-surface)" }}
                  >
                    {displayNameFor(targetPerson, persons.findIndex((p) => p.id === targetPerson.id))}
                  </span>
                  <span className="min-w-0 leading-relaxed">{resultLabel}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="relative z-10 h-8 shrink-0"
                  onClick={() => {
                    if (funAdjustment.type !== "none") runRandomFunAdjustment(funAdjustment.type)
                  }}
                >
                  やり直す
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

    </div>
  )
}
