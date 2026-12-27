"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import type { Bill, BillingSettings } from "@/lib/utils/billing"
import { BillBreakdown } from "./bill-breakdown"
import { BillingEditor } from "./billing-editor"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogHeader,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog"
import { ChevronRight, X, SlidersHorizontal, Link2, Pencil } from "lucide-react"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TaxiArt } from "@/components/layout/illustrations"
import { normalizeNumber } from "@/components/layout/controls"
import type { Table, TableMember, Order } from "@/lib/types/group"
import type { FunAdjustment } from "@/lib/utils/bill-adjustments"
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
  bill: Bill
  billing: BillingSettings
  onOrder: () => void
  onInvite: (button: HTMLButtonElement) => void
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
  active,
  table,
  currentUserId,
  currentMemberId,
  members,
  orders,
  memberColorMap,
  bill,
  billing,
  onInvite,
  onOrder,
  hasItems,
  payeeNote,
  recordToken,
  setPayeeNote,
  setRecordToken,
  syncFailed,
  paymentRefresh,
  refresh,
}: CheckoutProps) {
  const totalAmount = bill.totalAmount
  const [editing, setEditing] = useState(false)
  const [adjusting, setAdjusting] = useState(false)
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
    finishRoulette,
    cancelRoulette,
    rouletteCandidates,
    runRandomFunAdjustment,
  } = useFunAdjustmentRoulette({
    active,
    members,
    exemptMemberId,
    onResult: handleRouletteResult,
  })

  const [baseline, setBaseline] = useState<string | null>(null)
  const draftKey = JSON.stringify({
    payerId,
    multiPayer,
    paidAmounts: multiPayer ? paidAmounts : {},
    splitMode,
    memberWeights: splitMode === "weighted" ? memberWeights : {},
    exemptMemberId,
    funAdjustment,
  })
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
  const { saved, changed, failed, loading, reset, reload } = useSettlement(
    table.id,
    active,
    paymentRefresh,
    dirty,
    applySettings,
  )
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
  const paidEntries = members
    .map(m => ({
      memberId: m.id,
      amount: /^\d+$/.test(paidAmounts[m.id] ?? "") ? Number(paidAmounts[m.id]) : 0,
    }))
    .filter(p => p.amount > 0 && Number.isSafeInteger(p.amount))
  const paidTotal = paidEntries.reduce((sum, p) => sum + p.amount, 0)
  const paidRemaining = totalAmount - paidTotal
  const mainPayer = multiPayer
    ? [...paidEntries].sort((a, b) => b.amount - a.amount)[0]?.memberId
    : payerId
  useEffect(() => {
    setFunAdjustment(prev => {
      const eligibleMembers = members.filter(member => member.id !== exemptMemberId)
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
        (!members.some(m => m.id === prev.targetMemberId) || prev.targetMemberId === exemptMemberId)
      ) {
        return { type: "none" }
      }
      return prev
    })
  }, [members, mainPayer, exemptMemberId])

  useEffect(() => {
    if (exemptMemberId && !members.some(m => m.id === exemptMemberId)) {
      setExemptMemberId(null)
    }
  }, [exemptMemberId, members])

  const selectedFunTarget = members.find(m => m.id === funAdjustment.targetMemberId)
  const roulettePreviewMember = members.find(m => m.id === roulettePreviewMemberId)
  const funAdjustmentSummary = (() => {
    if (funAdjustment.type === "none" || !selectedFunTarget) return null
    if (funAdjustment.type === "remainder_roulette") {
      return `${selectedFunTarget.display_name} が100円未満の端数を担当`
    }
    if (funAdjustment.type === "lucky_discount") {
      return `${selectedFunTarget.display_name}が最大500円引き`
    }
    if (funAdjustment.type === "full_burden_roulette") {
      return `${selectedFunTarget.display_name} が全額担当`
    }
    return `${selectedFunTarget.display_name}が最大500円引き`
  })()

  const spinningAdjustmentLabel = (() => {
    if (spinningAdjustmentType === "remainder_roulette") return "端数だけルーレット"
    if (spinningAdjustmentType === "lucky_discount") return "1人だけ500円引き"
    if (spinningAdjustmentType === "full_burden_roulette") return "全額負担ルーレット"
    return ""
  })()

  // 前回の会計で書いた受け取り先を、この端末に覚えておく。
  useEffect(() => {
    try {
      setLastPayeeNote(localStorage.getItem("wm-payee-note") || "")
    } catch {
      /* 覚えていなくても動く */
    }
  }, [])
  const savePayeeNote = async (value: string) => {
    if (payeeSaving) return
    setPayeeSaving(true)
    try {
      const res = await fetch(`/api/tables/${table.id}`, {
        method: "PATCH",
        headers: menuHeaders(),
        body: JSON.stringify({ payeeNote: value.trim() || null }),
        signal: AbortSignal.timeout(15000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "受け取り先を保存できませんでした")
      setPayeeNote(data.payee_note ?? null)
      setPayeeDraft(null)
      try {
        if (data.payee_note) {
          localStorage.setItem("wm-payee-note", data.payee_note)
          setLastPayeeNote(data.payee_note)
        }
      } catch {
        /* 覚えていなくても動く */
      }
      toast.success(data.payee_note ? "受け取り先を保存しました" : "受け取り先を消しました")
    } catch (error) {
      toast.error(
        error instanceof Error && error.name !== "TimeoutError"
          ? error.message
          : "保存結果を確認できません。再読み込みして確認してください。",
      )
    } finally {
      setPayeeSaving(false)
    }
  }
  const changeRecordSharing = async (enabled: boolean) => {
    try {
      const res = await fetch(`/api/tables/${table.id}/record`, {
        method: "POST",
        headers: menuHeaders(),
        body: JSON.stringify({ enabled }),
        signal: AbortSignal.timeout(15000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "記録のリンクを変更できませんでした")
      setRecordToken(data.record_token ?? null)
      toast.success(
        data.record_token
          ? "見返せるリンクを付けました"
          : "リンクを止めました。以前のリンクは開けません",
      )
    } catch (error) {
      toast.error(
        error instanceof Error && error.name !== "TimeoutError"
          ? error.message
          : "保存結果を確認できません。再読み込みして確認してください。",
      )
    }
  }

  const [isCalculating, setIsCalculating] = useState(false)
  const showDraft =
    canSettle && (!hasSettlement || editing || dirty || !!saved?.needsRecalculation || changed)
  const valid =
    hasItems &&
    members.length >= 2 &&
    (!multiPayer || (!!paidEntries.length && !invalidPayment && paidRemaining === 0))
  const body =
    active &&
    settingsLoaded &&
    showDraft &&
    valid &&
    !syncFailed &&
    !changed &&
    !spinningAdjustmentType
      ? JSON.stringify({
          tableId: table.id,
          payerId: mainPayer,
          splitMode,
          memberWeights: splitMode === "weighted" ? memberWeights : {},
          exemptMemberId,
          funAdjustment,
          ...(multiPayer ? { payers: paidEntries } : {}),
        })
      : null
  const { preview, error, pending } = useSettlementPreview(body, saved?.revision, paymentRefresh)
  const conflicts = !!preview?.paidConflicts.length
  const outOfSync =
    !!preview &&
    (preview.totalAmount !== totalAmount ||
      preview.members.length !== members.length ||
      preview.members.some((m, index) => m.id !== members[index]?.id))
  const saveReady = !!preview && !outOfSync && !conflicts && !isCalculating && !!body
  const recordUrl =
    recordToken && typeof window !== "undefined"
      ? `${window.location.origin}/record/${recordToken}`
      : null

  async function calculatePayments() {
    if (!saveReady || !preview || !saved) return
    setIsCalculating(true)
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        body,
        signal: AbortSignal.timeout(15000),
        headers: {
          ...menuHeaders(),
          "X-Settlement-Snapshot": preview.snapshot,
          "X-Settlement-Revision": saved.revision,
        },
      })
      if (!res.ok) throw new Error((await res.json()).error || "会計を更新できませんでした")
      setBaseline(draftKey)
      setEditing(false)
      reload()
      toast.success(hasSettlement ? "会計を更新しました" : "会計を確定しました")
      requestAnimationFrame(() =>
        document.getElementById("payments-panel")?.scrollIntoView({ block: "start" }),
      )
    } catch (e) {
      toast.error(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "保存結果を確認できません。最新の会計を確認してください。",
      )
    } finally {
      setIsCalculating(false)
      refresh()
    }
  }

  if (!active) return null
  const readyToSplit = hasItems && members.length >= 2
  const locked = !settingsLoaded || isCalculating || changed
  const closed = hasSettlement && !showDraft && !saved.needsRecalculation
  const receipt = closed ? saved.bill : bill
  const exempt = members.find(member => member.id === exemptMemberId)
  const cancelEdit = () => {
    reset()
    setEditing(false)
  }
  return (
    <>
      <div className="payment-panel" id="payments-panel">
        {failed ? (
          <p role="alert">
            会計を取得できませんでした。
            <button className="action-link" onClick={refresh}>
              再試行
            </button>
          </p>
        ) : loading ? (
          <p role="status" className="note">
            会計を確認中…
          </p>
        ) : (
          saved &&
          (showDraft && (!hasItems || members.length < 2) ? (
            <div className="checkout-empty">
              <h2 className="title-2">
                {members.length < 2 ? "参加者を招待しましょう" : "まだ注文がありません"}
              </h2>
              {members.length < 2 ? (
                <button
                  type="button"
                  className="outline-action"
                  onClick={e => onInvite(e.currentTarget)}
                >
                  参加者を追加
                </button>
              ) : (
                <button type="button" className="outline-action" onClick={onOrder}>
                  注文画面へ
                </button>
              )}
            </div>
          ) : (
            <PaymentTracker
              settlement={saved}
              preview={preview}
              showDraft={showDraft}
              shareBlocked={syncFailed}
              weighted={splitMode === "weighted"}
              weights={memberWeights}
              exemptId={exemptMemberId}
              setWeight={(id, weight) => setMemberWeights(prev => ({ ...prev, [id]: weight }))}
              readOnly={table.is_archived || syncFailed || isCalculating}
              isOwner={isTableOwner}
              currentUserId={currentUserId}
              tableName={table.name}
              eventDate={table.event_date}
              currentMemberId={currentMemberId}
              memberColorMap={memberColorMap}
              members={members}
              orders={orders}
              canSettle={canSettle}
              payeeNote={payeeNote}
              recordUrl={recordUrl}
              refresh={refresh}
            />
          ))
        )}
      </div>
      <section
        className="split-settings"
        id="split-settings"
        aria-label="お会計"
        data-draft={showDraft}
      >
        <div className="checkout-total">
          <div className="receipt-row">
            <h2 className="font-semibold">
              {closed ? "確定した合計" : "お会計"}
              <small>{members.length}人</small>
            </h2>
            {isTableOwner && !table.is_archived && !closed && (
              <BillingEditor
                compact
                tableId={table.id}
                version={table.billing_version ?? 0}
                value={billing}
                orderSubtotal={bill.orderSubtotal}
                memberCount={members.length}
                onSaved={refresh}
              />
            )}
          </div>
          <strong className="yen">
            {receipt.totalAmount.toLocaleString("ja-JP")}
            <small>円</small>
          </strong>
          {(receipt.coverSubtotal > 0 ||
            receipt.chargeSubtotal > 0 ||
            receipt.taxMode === "excluded") && <BillBreakdown bill={receipt} hideTotal />}
        </div>

        {showDraft && saved?.needsRecalculation && (
          <p role="status" className="line-note">
            前回の確定額は{formatYen(saved.totalAmount)}です。変更後の負担額を確認してください。
          </p>
        )}
        {showDraft && readyToSplit && (
          <fieldset className="checkout-fields" disabled={locked}>
            <legend className="sr-only">割り勘の設定</legend>
            <div className="payer-line">
              <label htmlFor="payer">立て替えた人</label>
              <select
                className="straight-input"
                id="payer"
                value={multiPayer ? "multiple" : payerId}
                onChange={e => {
                  const id = e.target.value
                  setMultiPayer(id === "multiple")
                  if (id !== "multiple") setPayerId(id)
                }}
              >
                {members.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                    {m.id === currentMemberId ? "（自分）" : ""}
                  </option>
                ))}
                <option value="multiple">複数人で立て替え</option>
              </select>
            </div>
            {multiPayer && (
              <div className="space-y-2">
                <p className="note">立て替えた人だけ、店に払った額を入力してください。</p>
                {members.map(m => (
                  <div key={m.id} className="flex items-center gap-2">
                    <Label htmlFor={`paid-${m.id}`} className="min-w-0 flex-1 text-base">
                      {m.display_name}
                    </Label>
                    <Input
                      id={`paid-${m.id}`}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={10}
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
                {invalidPayment && (
                  <p className="form-error" role="alert">
                    立て替えた額を0円以上の整数で入力してください。
                  </p>
                )}
                <p
                  role="status"
                  className={`text-sm ${paidRemaining === 0 ? "text-muted-foreground" : "text-destructive"}`}
                >
                  <span className="whitespace-nowrap">入力 {formatYen(paidTotal)}</span> /{" "}
                  <span className="whitespace-nowrap">会計 {formatYen(totalAmount)}</span>
                  {paidRemaining > 0 && `（あと ${formatYen(paidRemaining)}）`}
                  {paidRemaining < 0 && `（${formatYen(-paidRemaining)} 多い）`}
                </p>
              </div>
            )}

            <div className="text-tabs" role="group" aria-label="割り方">
              <button
                type="button"
                aria-pressed={splitMode === "equal"}
                onClick={() => setSplitMode("equal")}
              >
                均等に割る
              </button>
              <button
                type="button"
                aria-pressed={splitMode === "weighted"}
                onClick={() => setSplitMode("weighted")}
              >
                差をつける
              </button>
            </div>
            <Dialog
              open={adjusting}
              onOpenChange={open => {
                if (!open) cancelRoulette()
                setAdjusting(open)
              }}
            >
              <DialogTrigger asChild>
                <button type="button" className="plain-action adjustment-button">
                  <SlidersHorizontal size={16} aria-hidden />
                  免除・割引・ルーレット
                </button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md">
                <DialogHeader className="text-left">
                  <DialogTitle>免除・割引・ルーレット</DialogTitle>
                  <DialogDescription>結果は確定前の負担額に反映されます。</DialogDescription>
                </DialogHeader>
                <fieldset className="min-w-0" disabled={locked}>
                  <div className="flex gap-2 flex-wrap justify-between items-center">
                    <label htmlFor="exempt">支払いを0円にする人</label>
                    <select
                      className="straight-input"
                      id="exempt"
                      value={exemptMemberId ?? ""}
                      onChange={e => setExemptMemberId(e.target.value || null)}
                    >
                      <option value="">指定しない</option>
                      {members.map(member => (
                        <option key={member.id} value={member.id}>
                          {member.display_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="fun-actions">
                    {(
                      [
                        ["remainder_roulette", "端数を1人に", "100円未満を抽選"],
                        ["lucky_discount", "1人だけ500円引き", "割引する人を抽選"],
                        ["full_burden_roulette", "1人が全額負担", "払う人を抽選"],
                        [
                          "organizer_bonus",
                          "立替者を500円引き",
                          mainPayer ? members.find(m => m.id === mainPayer)?.display_name : "",
                        ],
                      ] as const
                    ).map(([kind, title, hint]) => (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={funAdjustment.type === kind}
                        disabled={
                          !!spinningAdjustmentType ||
                          (kind === "organizer_bonus"
                            ? !mainPayer ||
                              mainPayer === exemptMemberId ||
                              !rouletteCandidates.some(m => m.id !== mainPayer)
                            : rouletteCandidates.length < (kind === "full_burden_roulette" ? 1 : 2))
                        }
                        onClick={() =>
                          kind === "organizer_bonus"
                            ? setFunAdjustment({
                                type: kind,
                                targetMemberId: mainPayer,
                                amount: 500,
                              })
                            : runRandomFunAdjustment(kind)
                        }
                      >
                        <strong>{title}</strong>
                        <span>{hint}</span>
                      </button>
                    ))}
                  </div>
                  {funAdjustment.type !== "none" && (
                    <button
                      type="button"
                      className="plain-action"
                      disabled={!!spinningAdjustmentType}
                      onClick={() => setFunAdjustment({ type: "none" })}
                    >
                      <X size={16} />
                      割引や抽選を解除
                    </button>
                  )}
                  {spinningAdjustmentType ? (
                    <div className="mt-2">
                      <p role="status">{spinningAdjustmentLabel}を抽選中</p>
                      <p className="font-bold text-xl my-2" aria-hidden>
                        {roulettePreviewMember?.display_name}
                      </p>
                      <div className="flex flex-wrap gap-x-5">
                        <button type="button" className="action-link" onClick={finishRoulette}>
                          すぐに結果を見る
                        </button>
                        <button type="button" className="plain-action" onClick={cancelRoulette}>
                          抽選をやめる
                        </button>
                      </div>
                    </div>
                  ) : (
                    funAdjustmentSummary && (
                      <div className="flex flex-wrap gap-x-3 justify-between items-center">
                        <p className="font-semibold" role="status">
                          {funAdjustmentSummary}
                        </p>
                        {funAdjustment.type !== "organizer_bonus" &&
                          funAdjustment.type !== "none" && (
                            <button
                              type="button"
                              className="action-link"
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
                              もう一度抽選
                            </button>
                          )}
                      </div>
                    )
                  )}
                </fieldset>
                <DialogClose asChild>
                  <button
                    type="button"
                    className="outline-action"
                    disabled={!!spinningAdjustmentType}
                  >
                    負担額を確認
                  </button>
                </DialogClose>
              </DialogContent>
            </Dialog>
            {(exempt || funAdjustmentSummary) && (
              <p className="line-note">
                {[exempt && exempt.display_name + "は支払い0円", funAdjustmentSummary]
                  .filter(Boolean)
                  .join(" ・ ")}
              </p>
            )}
          </fieldset>
        )}

        {showDraft && settingsLoaded && (
          <>
            {changed && (
              <p className="form-error" role="alert">
                別の画面で割り方が変わりました。最新の会計を確認してください。
              </p>
            )}
            {(error || outOfSync) && (
              <p className="form-error" role="alert">
                {error || "注文や参加者が変わりました。"}
                <button className="action-link" onClick={refresh}>
                  再読み込み
                </button>
              </p>
            )}
            {valid && (
              <div className="checkout-dock">
                <div className="confirm-row">
                  {(editing || dirty || changed) && (
                    <button
                      type="button"
                      className="plain-action"
                      disabled={isCalculating}
                      onClick={cancelEdit}
                    >
                      {changed ? "最新の設定を読む" : editing ? "キャンセル" : "変更を戻す"}
                    </button>
                  )}
                  {conflicts ? (
                    <button
                      type="button"
                      className="outline-action"
                      onClick={() =>
                        document
                          .querySelector(".payment-warning")
                          ?.scrollIntoView({ block: "center" })
                      }
                    >
                      支払い済みの金額を確認
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="main-action"
                      onClick={calculatePayments}
                      disabled={!saveReady}
                    >
                      {isCalculating
                        ? "保存中…"
                        : pending
                          ? "計算中…"
                          : hasSettlement
                            ? "変更を確定"
                            : "会計を確定"}
                    </button>
                  )}
                </div>
              </div>
            )}
            {!valid && (editing || dirty || changed) && (
              <button type="button" className="action-link" onClick={cancelEdit}>
                {editing ? "キャンセル" : "変更を戻す"}
              </button>
            )}
          </>
        )}

        {closed && (
          <div className="saved-summary">
            <div className="receipt-row">
              <span>割り方</span>
              <strong>{saved.splitMode === "weighted" ? "差をつける" : "均等割り"}</strong>
            </div>
            {saved.payers.map(p => (
              <div className="receipt-row" key={p.memberId}>
                <span>
                  <bdi>{p.name}</bdi>の立替額
                </span>
                <strong>{formatYen(p.amount)}</strong>
              </div>
            ))}
            {canSettle && (
              <button
                type="button"
                className="outline-action w-full"
                onClick={() => {
                  setEditing(true)
                  requestAnimationFrame(() => document.getElementById("payer")?.focus())
                }}
              >
                <Pencil size={15} aria-hidden />
                割り方を変更
              </button>
            )}
          </div>
        )}
        {!canSettle && !table.is_archived && !hasSettlement && (
          <p className="note">幹事が会計を確定すると、自分の支払いを確認できます。</p>
        )}

        {(isTableOwner || recordUrl) && (
          <Dialog>
            <DialogTrigger asChild>
              <button type="button" className="checkout-secondary">
                <Link2 size={18} aria-hidden />
                <span>{isTableOwner ? "受け取り先・記録の共有" : "記録のリンク"}</span>
                <ChevronRight size={16} aria-hidden />
              </button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader className="text-left">
                <DialogTitle>記録の共有</DialogTitle>
                <DialogDescription>{table.name}</DialogDescription>
              </DialogHeader>
              {isTableOwner && !table.is_archived && (
                <div className="pt-2">
                  <label htmlFor="payee-note" className="font-semibold">
                    受け取り先（任意）
                  </label>
                  <div className="flex gap-2 mt-2">
                    <input
                      id="payee-note"
                      placeholder="振込先や送金先のID"
                      maxLength={200}
                      value={payeeDraft}
                      disabled={payeeSaving}
                      onChange={e => setPayeeDraft(e.target.value)}
                      className="straight-input"
                    />
                    <button
                      type="button"
                      className="outline-action shrink-0"
                      disabled={payeeSaving || payeeDraft.trim() === (payeeNote ?? "")}
                      onClick={() => savePayeeNote(payeeDraft)}
                    >
                      保存
                    </button>
                  </div>
                  {!payeeDraft && !payeeNote && lastPayeeNote && (
                    <button
                      type="button"
                      className="action-link"
                      onClick={() => setPayeeDraft(lastPayeeNote)}
                    >
                      前回の受け取り先を使う
                    </button>
                  )}
                  <p className="line-note">保存すると、共有文と記録ページに表示されます。</p>
                </div>
              )}
              <RecordSharing
                url={recordUrl}
                onChange={isTableOwner ? changeRecordSharing : undefined}
              />
            </DialogContent>
          </Dialog>
        )}
        <Link href={`/group/table/${table.invite_token}/taxi`} className="checkout-taxi fine-rule">
          <TaxiArt />
          <strong>タクシー代を記録</strong>
          <ChevronRight size={17} aria-hidden />
        </Link>
      </section>
    </>
  )
}
