"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ChevronRight, Sparkles, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { TaxiArt } from "@/components/layout/illustrations"
import { normalizeNumber } from "@/components/layout/controls"
import type { Table, TableMember, Order } from "@/lib/types/group"
import type { FunAdjustment } from "@/lib/services/settlement"
import { menuHeaders } from "@/lib/menu/client"
import { formatYen } from "@/lib/utils/format"
import { useFunAdjustmentRoulette, type RouletteResult } from "./use-fun-adjustment-roulette"
import { PaymentTracker } from "./payment-tracker"
import { RecordSharing } from "./settlement-share-button"
import { useSettlement, useSettlementPreview, type Settlement } from "./use-settlement"

interface CheckoutProps {
  active: boolean
  table: Table
  currentUserId: string
  currentMemberId: string
  members: TableMember[]
  orders: Order[]
  memberColorMap: Record<string, string>
  totalAmount: number
  hasItems: boolean
  payeeNote: string | null
  recordToken: string | null
  setPayeeNote: (value: string | null) => void
  setRecordToken: (value: string | null) => void
  syncFailed: boolean
  paymentRefresh: number
  refresh: () => void
}

export function TableCheckout({
  active, table, currentUserId, currentMemberId, members, orders, memberColorMap, totalAmount, hasItems,
  payeeNote, recordToken, setPayeeNote, setRecordToken, syncFailed, paymentRefresh, refresh,
}: CheckoutProps) {
  const isTableOwner = table.owner_user_id === currentUserId
  const canSettle = (isTableOwner || !table.owner_user_id) && !table.is_archived
  const [payeeInput, setPayeeDraft] = useState<string | null>(null)
  const payeeDraft = payeeInput ?? payeeNote ?? ""
  const [payeeSaving, setPayeeSaving] = useState(false)
  const [lastPayeeNote, setLastPayeeNote] = useState("")
  const [payerId, setPayerId] = useState<string>(currentMemberId)
  // 店に払った人が複数いるとき: 参加者ごとの払った額（入力中の文字列）
  const [multiPayer, setMultiPayer] = useState(false)
  const [paidAmounts, setPaidAmounts] = useState<Record<string, string>>({})
  const [splitMode, setSplitMode] = useState<"equal" | "weighted">("equal")
  const [memberWeights, setMemberWeights] = useState<Record<string, "more" | "normal" | "less">>({})
  const [exemptMemberId, setExemptMemberId] = useState<string | null>(null)
  const [funAdjustment, setFunAdjustment] = useState<FunAdjustment>({ type: "none" })
  const handleRouletteResult = useCallback((result: RouletteResult) => {
    setFunAdjustment({
      type: result.type,
      targetMemberId: result.targetMemberId,
      amount: result.amount,
    })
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
    members,
    exemptMemberId,
    onResult: handleRouletteResult,
  })

  const [baseline, setBaseline] = useState<string | null>(null)
  const draftKey = JSON.stringify({ payerId, multiPayer, paidAmounts: multiPayer ? paidAmounts : {},
    splitMode, memberWeights: splitMode === "weighted" ? memberWeights : {}, exemptMemberId, funAdjustment })
  const dirty = baseline !== null && draftKey !== baseline
  function applySettings(next: Settlement) {
    const { settings } = next
    setPayerId(next.payerId ?? currentMemberId)
    setMultiPayer(next.payers.length > 1)
    setPaidAmounts(Object.fromEntries(next.payers.map(p => [p.memberId, String(p.amount)])))
    setSplitMode(settings.splitMode ?? "equal")
    setMemberWeights(settings.memberWeights ?? {})
    setExemptMemberId(settings.exemptMemberId ?? null)
    setFunAdjustment(settings.funAdjustment ?? { type: "none" })
    setBaseline(null)
  }
  const { saved, changed, failed, loading, reset, reload } =
    useSettlement(table.id, active, paymentRefresh, dirty, applySettings)
  const hasSettlement = !!saved?.payerId
  const settingsLoaded = !!saved && !failed && !loading
  useEffect(() => {
    if (settingsLoaded && baseline === null) setBaseline(draftKey)
  }, [settingsLoaded, baseline, draftKey])
  useEffect(() => {
    if (!members.some(member => member.id === payerId)) setPayerId(currentMemberId)
  }, [members, payerId, currentMemberId])

  // 複数人で払ったときの入力。会計の合計と同じになったら確定できる。
  const invalidPayment = members.some(m => {
    const value = paidAmounts[m.id] ?? ""
    return value !== "" && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
  })
  const paidEntries = members.map((m) => ({ memberId: m.id, amount: /^\d+$/.test(paidAmounts[m.id] ?? "") ? Number(paidAmounts[m.id]) : 0 })).filter(p => p.amount > 0 && Number.isSafeInteger(p.amount))
  const paidTotal = paidEntries.reduce((sum, p) => sum + p.amount, 0)
  const paidRemaining = totalAmount - paidTotal
  const mainPayer = multiPayer ? [...paidEntries].sort((a, b) => b.amount - a.amount)[0]?.memberId : payerId
  useEffect(() => {
    setFunAdjustment((prev) => {
      const eligibleMembers = members.filter((member) => member.id !== exemptMemberId)
      if (
        (prev.type === "remainder_roulette" || prev.type === "lucky_discount") &&
        eligibleMembers.length < 2
      ) {
        return { type: "none" }
      }
      if (prev.type === "organizer_bonus" && prev.targetMemberId !== mainPayer) {
        return { ...prev, targetMemberId: mainPayer, amount: prev.amount || 500 }
      }
      if (
        prev.type !== "none" &&
        prev.targetMemberId &&
        (!members.some((m) => m.id === prev.targetMemberId) || prev.targetMemberId === exemptMemberId)
      ) {
        return { type: "none" }
      }
      return prev
    })
  }, [members, mainPayer, exemptMemberId])

  useEffect(() => {
    if (exemptMemberId && !members.some((m) => m.id === exemptMemberId)) {
      setExemptMemberId(null)
    }
  }, [exemptMemberId, members])

  const selectedFunTarget = members.find((m) => m.id === funAdjustment.targetMemberId)
  const roulettePreviewMember = members.find((m) => m.id === roulettePreviewMemberId)
  const funAdjustmentSummary = (() => {
    if (funAdjustment.type === "none" || !selectedFunTarget) return null
    if (funAdjustment.type === "remainder_roulette") {
      return `${selectedFunTarget.display_name} が100円未満の端数を担当`
    }
    if (funAdjustment.type === "lucky_discount") {
      return `${selectedFunTarget.display_name} が500円引き`
    }
    if (funAdjustment.type === "full_burden_roulette") {
      return `${selectedFunTarget.display_name} が全額担当`
    }
    return `${selectedFunTarget.display_name} が500円引き`
  })()

  const funAdjustmentResultLabel = (() => {
    if (funAdjustment.type === "remainder_roulette") return "が100円未満の端数を担当"
    if (funAdjustment.type === "lucky_discount") return "が500円引き"
    if (funAdjustment.type === "organizer_bonus") return "が500円引き"
    if (funAdjustment.type === "full_burden_roulette") return "が全額担当"
    return ""
  })()

  const spinningAdjustmentLabel = (() => {
    if (spinningAdjustmentType === "remainder_roulette") return "端数だけルーレット"
    if (spinningAdjustmentType === "lucky_discount") return "1人だけ500円引き"
    if (spinningAdjustmentType === "full_burden_roulette") return "全額負担ルーレット"
    return ""
  })()


  // 前回の会計で書いた受け取り先を、この端末に覚えておく。
  useEffect(() => {
    try { setLastPayeeNote(localStorage.getItem("wm-payee-note") || "") } catch { /* 覚えていなくても動く */ }
  }, [])
  const savePayeeNote = async (value: string) => {
    if (payeeSaving) return
    setPayeeSaving(true)
    try {
      const res = await fetch(`/api/tables/${table.id}`, {
        method: "PATCH", headers: menuHeaders(),
        body: JSON.stringify({ payeeNote: value.trim() || null }), signal: AbortSignal.timeout(15000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "受け取り先を保存できませんでした")
      setPayeeNote(data.payee_note ?? null); setPayeeDraft(null)
      try { if (data.payee_note) { localStorage.setItem("wm-payee-note", data.payee_note); setLastPayeeNote(data.payee_note) } } catch { /* 覚えていなくても動く */ }
      toast.success(data.payee_note ? "受け取り先を保存しました" : "受け取り先を消しました")
    } catch (error) { toast.error(error instanceof Error && error.name !== "TimeoutError" ? error.message : "保存結果を確認できません。再読み込みして確認してください。") }
    finally { setPayeeSaving(false) }
  }
  const changeRecordSharing = async (enabled: boolean) => {
    try {
      const res = await fetch(`/api/tables/${table.id}/record`, {
        method: "POST", headers: menuHeaders(),
        body: JSON.stringify({ enabled }), signal: AbortSignal.timeout(15000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "記録のリンクを変更できませんでした")
      setRecordToken(data.record_token ?? null)
      toast.success(data.record_token ? "見返せるリンクを付けました" : "リンクを止めました。以前のリンクは開けません")
    } catch (error) { toast.error(error instanceof Error && error.name !== "TimeoutError" ? error.message : "保存結果を確認できません。再読み込みして確認してください。") }
  }

  const [isCalculating, setIsCalculating] = useState(false)
  const showDraft = canSettle && (!hasSettlement || dirty || !!saved?.needsRecalculation || changed)
  const valid = hasItems && members.length >= 2 && (!multiPayer || (!!paidEntries.length && !invalidPayment && paidRemaining === 0))
  const body = active && settingsLoaded && showDraft && valid && !syncFailed && !changed && !spinningAdjustmentType
    ? JSON.stringify({ tableId: table.id, payerId: mainPayer, splitMode, memberWeights: splitMode === "weighted" ? memberWeights : {},
        exemptMemberId, funAdjustment, ...(multiPayer ? { payers: paidEntries } : {}) })
    : null
  const { preview, error, pending } = useSettlementPreview(body, saved?.revision, paymentRefresh)
  const conflicts = !!preview?.paidConflicts.length
  const saveReady = !!preview && !conflicts && !isCalculating && !!body
  const recordUrl = recordToken && typeof window !== "undefined" ? `${window.location.origin}/record/${recordToken}` : null

  async function calculatePayments() {
    if (!saveReady || !preview || !saved) return
    setIsCalculating(true)
    try {
      const res = await fetch("/api/payments", {
        method: "POST", body, signal: AbortSignal.timeout(15000),
        headers: { ...menuHeaders(), "X-Settlement-Snapshot": preview.snapshot, "X-Settlement-Revision": saved.revision },
      })
      if (!res.ok) throw new Error((await res.json()).error || "会計を更新できませんでした")
      setBaseline(draftKey)
      reload()
      toast.success(hasSettlement ? "会計を更新しました" : "会計を確定しました")
      requestAnimationFrame(() => document.getElementById("payments-panel")?.scrollIntoView({ block: "start" }))
    } catch (e) {
      toast.error(e instanceof Error && e.name === "Error" ? e.message : "保存結果を確認できません。最新の会計を確認してください。")
    } finally {
      setIsCalculating(false)
      refresh()
    }
  }

  if (!active) return null
  const single = !hasSettlement && canSettle
  return <>
    <div className="payment-panel" id="payments-panel">
      {failed ? <p role="alert">会計を取得できませんでした。<button className="action-link" onClick={refresh}>再試行</button></p>
        : loading ? <p role="status" className="note">会計を確認中…</p>
        : saved && <PaymentTracker
            settlement={saved} preview={preview} showDraft={showDraft || syncFailed || !!spinningAdjustmentType}
            readOnly={table.is_archived || syncFailed || isCalculating} isOwner={isTableOwner} currentUserId={currentUserId}
            tableName={table.name} eventDate={table.event_date} currentMemberId={currentMemberId}
            memberColorMap={memberColorMap} members={members} orders={orders} canSettle={canSettle}
            payeeNote={payeeNote} recordUrl={recordUrl} refresh={refresh} />}
    </div>
    <section className={`split-settings${single ? " first-settlement" : ""}`} id="split-settings" aria-label="割り勘の設定">
      {!canSettle && !table.is_archived && <p className="note">割り方は幹事が設定します。自分が払った分と受け取った分にチェックを付けられます。</p>}
      {canSettle && <fieldset disabled={!settingsLoaded || isCalculating || changed} className="min-w-0 grid gap-4">
        <legend className="title-2 mb-3">割り勘の設定</legend>
        {single && <div className="receipt-row"><span>合計</span><strong>{formatYen(totalAmount)}</strong></div>}
        <div>
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <label className="font-semibold" htmlFor="payer">{multiPayer ? "店に払った人" : "店に払う人"}</label>
            {!multiPayer && <select id="payer" className="straight-input" value={payerId} onChange={e => setPayerId(e.target.value)}>
              {members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}
            </select>}
          </div>
          <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
            複数人で立て替えた
            <Switch checked={multiPayer} onCheckedChange={value => {
              setMultiPayer(value)
              if (value && !Object.values(paidAmounts).some(Boolean)) setPaidAmounts({ [payerId]: String(totalAmount) })
            }} />
          </label>
          {multiPayer && (
            <div className="space-y-2 py-2">
              <p className="note">立て替えた人だけ、店に払った額を入力してください。</p>
              {members.map((m) => (
                <div key={m.id} className="flex items-center gap-2">
                  <Label htmlFor={`paid-${m.id}`} className="min-w-0 flex-1 text-base">{m.display_name}</Label>
                  <Input
                    id={`paid-${m.id}`}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    placeholder="0"
                    value={paidAmounts[m.id] ?? ""}
                    onChange={e => {
                      const next = normalizeNumber(e.target.value)
                      setPaidAmounts(prev => ({ ...prev, [m.id]: next }))
                    }}
                    className="h-11 w-32 text-right text-base"
                  />
                  <span className="text-sm text-muted-foreground">円</span>
                </div>
              ))}
              {invalidPayment && <p className="form-error" role="alert">立て替えた額を0円以上の整数で入力してください。</p>}
              <p role="status" className={`text-sm ${paidRemaining === 0 ? "text-muted-foreground" : "text-destructive"}`}>
                入力の合計 {formatYen(paidTotal)} / 会計の合計 {formatYen(totalAmount)}
                {paidRemaining > 0 && `（あと ${formatYen(paidRemaining)}）`}
                {paidRemaining < 0 && `（${formatYen(-paidRemaining)} 多い）`}
              </p>
            </div>
          )}
        </div>

        <div>
          <h3 className="font-semibold mb-2">割り方</h3>
          <div className="text-tabs" role="group" aria-label="割り方">
            <button type="button" aria-pressed={splitMode === "equal"} onClick={() => setSplitMode("equal")}>均等に割る</button>
            <button type="button" aria-pressed={splitMode === "weighted"} onClick={() => setSplitMode("weighted")}>差をつける</button>
          </div>
          {splitMode === "weighted" && <>
            <p className="line-note">普通を1として、少なめは0.5倍、多めは1.5倍で分けます。</p>
            {members.map(member => <div key={member.id} className="split-row">
              <span>{member.display_name}</span>
              {exemptMemberId === member.id ? <span>0円</span> : <div role="group" aria-label={member.display_name + "の負担"}>
                {(["less", "normal", "more"] as const).map(tier => (
                  <button key={tier} type="button" aria-pressed={(memberWeights[member.id] ?? "normal") === tier}
                    onClick={() => setMemberWeights(prev => ({ ...prev, [member.id]: tier }))}>
                    {tier === "more" ? "多め" : tier === "less" ? "少なめ" : "普通"}
                  </button>
                ))}
              </div>}
            </div>)}
          </>}
        </div>
        <div className="flex gap-2 flex-wrap justify-between items-center">
          <label htmlFor="exempt">支払いを0円にする人</label>
          <select className="straight-input" id="exempt" value={exemptMemberId ?? ""}
            onChange={e => setExemptMemberId(e.target.value || null)}>
            <option value="">指定しない</option>
            {members.map(member => <option key={member.id} value={member.id}>{member.display_name}</option>)}
          </select>
        </div>
        {isTableOwner && <div className="fine-rule pt-3">
          <label htmlFor="payee-note" className="font-semibold">受け取り先（任意）</label>
          <div className="flex gap-2 mt-2">
            <input id="payee-note" placeholder="振込先や送金先のID" maxLength={200} value={payeeDraft} disabled={payeeSaving}
              onChange={e => setPayeeDraft(e.target.value)} className="straight-input" />
            <button type="button" className="outline-action shrink-0" disabled={payeeSaving || payeeDraft.trim() === (payeeNote ?? "")}
              onClick={() => savePayeeNote(payeeDraft)}>保存</button>
          </div>
          {!payeeDraft && !payeeNote && lastPayeeNote && <button type="button" className="action-link" onClick={() => setPayeeDraft(lastPayeeNote)}>
            前回の受け取り先を使う
          </button>}
          <p className="line-note">保存すると、共有文と記録ページに表示されます。</p>
        </div>}
      </fieldset>}
      <RecordSharing url={recordUrl} onChange={isTableOwner && !table.is_archived ? changeRecordSharing : undefined} />
      <Link href={`/group/table/${table.invite_token}/taxi`} className="checkout-taxi fine-rule">
        <TaxiArt />
        <div><strong>タクシー代を分ける</strong><span className="note block">飲食代と別に記録</span></div>
        <ChevronRight size={17} aria-hidden />
      </Link>
      {canSettle && <fieldset className="fine-rule min-w-0 pt-3" disabled={!settingsLoaded || isCalculating || changed}>
        <h3 className="font-semibold">ルーレット・割引</h3>
        <div className="fun-actions">
          {([
            ["remainder_roulette", "端数を1人に", "100円未満を抽選"],
            ["lucky_discount", "1人だけ500円引き", "割引する人を抽選"],
            ["full_burden_roulette", "1人が全額負担", "払う人を抽選"],
            ["organizer_bonus", "立替者を500円引き", mainPayer ? members.find(m => m.id === mainPayer)?.display_name : ""],
          ] as const).map(([kind, title, hint]) => <button key={kind} type="button" aria-pressed={funAdjustment.type === kind}
            disabled={!!spinningAdjustmentType || (kind === "organizer_bonus"
              ? !mainPayer || mainPayer === exemptMemberId || !rouletteCandidates.some(m => m.id !== mainPayer)
              : rouletteCandidates.length < (kind === "full_burden_roulette" ? 1 : 2))}
            onClick={() => kind === "organizer_bonus"
              ? setFunAdjustment({ type: kind, targetMemberId: mainPayer, amount: 500 })
              : runRandomFunAdjustment(kind)}>
            <strong>{title}</strong><span>{hint}</span>
          </button>)}
        </div>
        {funAdjustment.type !== "none" && <button type="button" className="plain-action" disabled={!!spinningAdjustmentType}
          onClick={() => setFunAdjustment({ type: "none" })}><X size={16} />割引や抽選を解除</button>}
        {spinningAdjustmentType && rouletteMembers.length > 0 && (
          <div className="wm-roulette-stage space-y-3 rounded-lg p-3" aria-live="polite">
            <div className="relative z-10 flex items-center justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <Sparkles className="h-4 w-4 text-[#F2C14E]" />
                {spinningAdjustmentLabel}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                {roulettePreviewMember && (
                  <span className="hidden max-w-[8rem] truncate rounded-full border border-white/15 bg-white/10 px-2 py-1 text-[11px] font-bold text-white/80 sm:inline-flex">
                    {roulettePreviewMember.display_name}
                  </span>
                )}
                <span className="rounded-full border border-white/15 bg-white/10 px-2 py-1 text-[11px] font-bold text-white/80">
                  抽選中
                </span>
              </div>
            </div>
            <div className="wm-roulette-window relative z-10 overflow-hidden rounded-lg py-8">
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
                      className={`wm-roulette-item mx-1 flex h-14 w-[120px] shrink-0 items-center justify-center truncate rounded-full border px-3 text-center text-sm font-black shadow-sm transition-transform duration-75 ${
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

        {!spinningAdjustmentType && funAdjustmentSummary && (
          <div className="wm-roulette-result relative flex flex-col gap-2 overflow-hidden rounded-lg bg-background px-3 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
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
              <Sparkles className="h-4 w-4 shrink-0 text-primary" />
              {selectedFunTarget && (
                <span
                  className="max-w-full rounded-full px-2.5 py-1 text-sm font-black text-foreground sm:max-w-[9rem] sm:truncate"
                  style={{ backgroundColor: memberColorMap[selectedFunTarget.id] || "var(--wm-surface)" }}
                >
                  {selectedFunTarget.display_name}
                </span>
              )}
              <span className="min-w-0 leading-relaxed">{funAdjustmentResultLabel}</span>
            </span>
            {(funAdjustment.type === "remainder_roulette" ||
              funAdjustment.type === "lucky_discount" ||
              funAdjustment.type === "full_burden_roulette") && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="relative z-10 h-8 shrink-0"
                onClick={() => {
                  if (
                    funAdjustment.type === "remainder_roulette" ||
                    funAdjustment.type === "lucky_discount" ||
                    funAdjustment.type === "full_burden_roulette"
                  ) {
                    runRandomFunAdjustment(funAdjustment.type)
                  }
                }}
              >
                やり直す
              </Button>
            )}
          </div>
        )}
      </fieldset>}
      {showDraft && settingsLoaded && <>
        {!hasItems && <p className="note">注文を追加すると会計できます。</p>}
        {members.length < 2 && <p className="note">参加者が2人以上になると割り勘できます。</p>}
        {changed && <p className="form-error" role="alert">別の画面で割り方が変わりました。最新の会計を確認してください。</p>}
        {error && <p className="form-error" role="alert">{error} <button className="action-link" onClick={refresh}>再試行</button></p>}
        {valid && <div className="checkout-dock">
          <div className="confirm-row">
            {(dirty || changed) && <button type="button" className="plain-action" disabled={isCalculating} onClick={reset}>
              {changed ? "最新の設定を読む" : "変更を戻す"}</button>}
            {changed || conflicts ? <a className="outline-action" href="#payments-panel" onClick={e => {
              e.preventDefault()
              document.getElementById("payments-panel")?.scrollIntoView()
            }}>金額を確認</a> :
              <button type="button" className="main-action" onClick={calculatePayments} disabled={!saveReady}>
                {isCalculating ? "保存中…" : pending ? "計算中…" : hasSettlement ? "変更を確定" : "会計を確定"}
              </button>}
          </div>
        </div>}
        {!valid && (dirty || changed) && <button type="button" className="action-link" onClick={reset}>変更を戻す</button>}
      </>}
    </section>
  </>
}
