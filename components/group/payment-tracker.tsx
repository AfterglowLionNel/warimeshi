"use client"

import { useState } from "react"
import { toast } from "sonner"
import { getGuestToken } from "@/lib/guest/guest-session"
import { formatYen } from "@/lib/utils/format"
import { myPayment } from "@/lib/utils/my-payment"
import { Checkbox } from "@/components/ui/checkbox"
import { ConfirmAction, Yen } from "@/components/layout/controls"
import { SettlementShareButton } from "./settlement-share-button"
import type { Order, TableMember } from "@/lib/types/group"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { ArrowRight } from "lucide-react"
import type { Preview, SavedPayment, Settlement } from "./use-settlement"

interface PaymentTrackerProps {
  settlement: Settlement
  preview?: Preview
  showDraft: boolean
  shareBlocked: boolean
  weighted: boolean
  weights: Record<string, "more" | "normal" | "less">
  exemptId: string | null
  setWeight: (id: string, weight: "more" | "normal" | "less") => void
  readOnly: boolean
  isOwner: boolean
  currentUserId: string
  tableName: string
  eventDate?: string | null
  currentMemberId: string
  memberColorMap: Record<string, string>
  members: TableMember[]
  orders: Order[]
  canSettle: boolean
  payeeNote?: string | null
  recordUrl?: string | null
  refresh: () => void
}

export function PaymentTracker({
  settlement,
  preview,
  showDraft,
  shareBlocked,
  weighted,
  weights,
  exemptId,
  setWeight,
  readOnly,
  isOwner,
  currentUserId,
  tableName,
  eventDate,
  currentMemberId,
  memberColorMap,
  members,
  orders,
  canSettle,
  payeeNote,
  recordUrl,
  refresh,
}: PaymentTrackerProps) {
  const [pending, setPending] = useState<string | null>(null)
  const togglePaid = async (paymentId: string, isPaid: boolean) => {
    if (pending) return
    setPending(paymentId)
    try {
      const token = getGuestToken()
      const res = await fetch(`/api/payments/${paymentId}`, {
        method: "PATCH",
        signal: AbortSignal.timeout(15000),
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "X-Guest-Token": token } : {}),
        },
        body: JSON.stringify({ isPaid }),
      })
      if (res.status === 404)
        throw new Error("この支払いは変更されました。最新の金額と支払い先を確認してください。")
      if (!res.ok) throw new Error((await res.json()).error || "更新に失敗しました")
      toast.success(isPaid ? "支払い済みにしました" : "未払いに戻しました")
    } catch (error) {
      toast.error(
        error instanceof Error && error.name === "Error"
          ? error.message
          : "支払い状況を確認できません。最新の状態を確認してください。",
      )
    } finally {
      refresh()
      setPending(null)
    }
  }
  const { settings: saved, needsRecalculation, payerName } = settlement
  const { memberAmounts, totalAmount, bill, payers } = preview ?? settlement
  const stale = !showDraft && needsRecalculation
  const nameMap = new Map(members.map(m => [m.id, m.display_name]))
  for (const m of preview?.members ?? []) nameMap.set(m.id, m.displayName)
  const name = (id: string) => nameMap.get(id) ?? "不明"
  const payments: SavedPayment[] = preview
    ? preview.transfers.map(({ from, to, amount }) => {
        const prior = settlement.data.find(
          p => p.fromMemberId === from && p.toMemberId === to && p.amount === amount,
        )
        return {
          id: `${from}:${to}`,
          fromMemberId: from,
          toMemberId: to,
          amount,
          fromName: name(from),
          toName: name(to),
          isPaid: !!prior?.isPaid,
          paidAt: prior?.paidAt ?? null,
        }
      })
    : settlement.data
  const canMark = (p: SavedPayment) =>
    !readOnly &&
    (isOwner ||
      p.fromMemberId === currentMemberId ||
      p.toMemberId === currentMemberId ||
      members.some(
        m =>
          (m.id === p.fromMemberId || m.id === p.toMemberId) &&
          !m.user_id &&
          m.added_by_user_id === currentUserId,
      ))
  const mine = myPayment(payments, currentMemberId)
  const paid = payments.filter(payment => payment.isPaid).length
  const paidByMember = new Map(payers.map(p => [p.memberId, p.amount]))
  const multiPayer = payers.length > 1
  const shareMembers = Array.from(nameMap, ([id, name]) => ({ id, name })).filter(m =>
    Object.hasOwn(memberAmounts, m.id),
  )
  const shareEntries = payments.map(p => ({
    memberName: p.fromName,
    amount: p.amount,
    isPaid: p.isPaid,
    ...(multiPayer ? { toName: p.toName } : {}),
  }))
  const target = members.find(member => member.id === saved.funAdjustment?.targetMemberId)
  const exempt = members.find(member => member.id === saved.exemptMemberId)
  const adjustment = saved.funAdjustment
  const adjustmentSummary =
    [
      exempt && `${exempt.display_name} は支払い0円`,
      target &&
        adjustment &&
        adjustment.type !== "none" &&
        target.display_name +
          (adjustment.type === "full_burden_roulette"
            ? " が全額担当"
            : adjustment.type === "remainder_roulette"
              ? " が100円未満の端数を担当"
              : ` が${adjustment.amount ?? 500}円引き`),
    ]
      .filter(Boolean)
      .join(" / ") || null
  const shareMemberSummaries = shareMembers.map(member => ({
    memberName: member.name,
    amount: memberAmounts[member.id] || 0,
    isPayer: paidByMember.has(member.id),
    color: memberColorMap[member.id],
  }))

  const shareBreakdowns = shareMembers.map(member => {
    const memberOrders = orders
      .filter(order => order.member_id === member.id && !order.deleted_at)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())

    return {
      memberName: member.name || "不明",
      totalAmount: memberOrders.reduce((sum, order) => sum + order.line_total, 0),
      color: memberColorMap[member.id],
      items: memberOrders.map(order => ({
        itemName: order.item_name || "名称なし",
        quantity: order.quantity,
        amount: order.line_total,
      })),
    }
  })

  const canShare = !showDraft && !stale && !!settlement.payerId && !shareBlocked
  const rows = showDraft
    ? members.map(member => ({ id: member.id, name: member.display_name }))
    : shareMembers
  const adjusting = showDraft && weighted
  const showAdvances = multiPayer && !adjusting && (!showDraft || !!preview)
  const waiting = showDraft && !preview
  const burdens = (
    <table
      className={totalAmount >= 10_000_000 ? "burdens large-amounts" : "burdens"}
      aria-label="各自の負担"
    >
      <thead>
        <tr>
          <th scope="col">名前</th>
          {adjusting && <th scope="col">割合</th>}
          {showAdvances && <th scope="col">立替額</th>}
          <th scope="col">負担額</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(m => (
          <tr key={m.id}>
            <th scope="row">
              <bdi>{m.name}</bdi>
              {m.id === currentMemberId && <small>自分</small>}
            </th>
            {adjusting && (
              <td>
                {exemptId === m.id ? (
                  "免除"
                ) : (
                  <select
                    value={weights[m.id] ?? "normal"}
                    aria-label={m.name + "の負担"}
                    disabled={readOnly}
                    className="straight-input weight-input"
                    onChange={event => {
                      const next = event.target.value
                      if (next === "less" || next === "normal" || next === "more")
                        setWeight(m.id, next)
                    }}
                  >
                    <option value="less">少なめ</option>
                    <option value="normal">普通</option>
                    <option value="more">多め</option>
                  </select>
                )}
              </td>
            )}
            {showAdvances && <td>{formatYen(paidByMember.get(m.id) ?? 0)}</td>}
            <td>
              {waiting || !Object.hasOwn(memberAmounts, m.id)
                ? "—"
                : formatYen(memberAmounts[m.id])}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  const transfers =
    payments.length === 0 ? (
      <p className="py-3">参加者間の送金はありません。</p>
    ) : (
      <ul className="transfer-list">
        {payments.map(p => {
          const self = p.fromMemberId === currentMemberId || p.toMemberId === currentMemberId
          const allowed = !showDraft && canMark(p) && (!stale || p.isPaid)
          return (
            <li key={p.id}>
              <label
                className={`transfer-line${allowed ? " editable" : ""}${self ? " involved" : ""}`}
              >
                <span className="transfer-parties">
                  <bdi>{p.fromName}</bdi>
                  <ArrowRight size={15} aria-hidden />
                  <span className="sr-only">から</span>
                  <bdi>{p.toName}</bdi>
                  <span className="sr-only">へ</span>
                </span>
                <strong>{formatYen(p.amount)}</strong>
                {!showDraft && (
                  <span className="transfer-check">
                    <Checkbox
                      aria-label={`${p.fromName}から${p.toName}への支払い済み`}
                      disabled={!allowed || !!pending}
                      checked={p.isPaid}
                      onCheckedChange={checked => void togglePaid(p.id, !!checked)}
                    />
                    <span>{p.isPaid ? "済み" : "未払い"}</span>
                  </span>
                )}
              </label>
            </li>
          )
        })}
      </ul>
    )

  if (!showDraft && !settlement.payerId) return <p className="note">まだ会計が確定していません。</p>
  const detail = showDraft ? "送金先を確認" : "各自の負担を見る"
  const detailDialog = (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="action-link" disabled={waiting}>
          {detail}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="text-left">
          <DialogTitle>{showDraft ? "確定後の送金先" : "各自の負担"}</DialogTitle>
          <DialogDescription>
            {tableName} ・ {formatYen(totalAmount)}
          </DialogDescription>
        </DialogHeader>
        {showDraft ? transfers : burdens}
        {!showDraft && adjustmentSummary && <p className="note">{adjustmentSummary}</p>}
      </DialogContent>
    </Dialog>
  )

  if (showDraft)
    return (
      <section aria-label="確定前の金額" className="payment-tracker">
        <div className="tracker-heading">
          <h2 className="title-2">各自の負担</h2>
          {detailDialog}
        </div>
        {adjusting && (
          <p className="line-note mb-3">
            注文分は少なめが半分、多めが1.5倍です。お通しとチャージは均等に割ります。
          </p>
        )}
        {burdens}
        {!!preview?.paidConflicts.length && (
          <div className="payment-warning" role="alert">
            <strong>支払い済みの記録と金額が合いません。</strong>
            <p className="note">
              割り方を見直してください。チェックが間違っていたときだけ、未払いに戻せます。
            </p>
            {preview.paidConflicts.map(row => {
              const old = settlement.data.find(
                p =>
                  p.fromMemberId === row.fromMemberId &&
                  p.toMemberId === row.toMemberId &&
                  p.isPaid,
              )
              const line = `${name(row.fromMemberId)} → ${name(row.toMemberId)} ${formatYen(row.paidAmount)}`
              return (
                <div className="flex flex-wrap items-center justify-between gap-x-2" key={line}>
                  <span>
                    {line}（変更後 {formatYen(row.nextAmount)}）
                  </span>
                  {old && canMark(old) && (
                    <ConfirmAction
                      title="未払いに戻しますか？"
                      detail={line + " の支払い済みのチェックを外します。"}
                      action="未払いに戻す"
                      onConfirm={() => void togglePaid(old.id, false)}
                    >
                      <button className="action-link" disabled={!!pending}>
                        未払いに戻す
                      </button>
                    </ConfirmAction>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    )

  return (
    <section aria-label="確定した支払い" className="payment-tracker">
      {stale ? (
        <p className="form-error" role="status">
          {canSettle
            ? "前回の会計です。注文や参加者、料金を確認してください。"
            : "幹事が更新するまで前回の会計を表示します。"}
        </p>
      ) : (
        <div className="my-transfer" aria-live="polite" aria-atomic="true">
          <div>
            <span className="note">
              <bdi>{name(currentMemberId)}</bdi>（自分）
            </span>
            <strong className="block">{mine.label}</strong>
          </div>
          {mine.amount > 0 && <Yen amount={mine.amount} />}
        </div>
      )}
      <div className="tracker-heading">
        <h2 className="title-2">{stale ? "前回の支払い" : "みんなの支払い"}</h2>
        {payments.length > 0 && (
          <span className="note">
            {paid} / {payments.length}件 支払い済み
          </span>
        )}
      </div>
      {transfers}
      <div className="text-right">{detailDialog}</div>
      {canShare && (
        <SettlementShareButton
          tableName={tableName}
          eventDate={eventDate}
          perPerson={memberAmounts[currentMemberId] || 0}
          entries={shareEntries}
          totalAmount={totalAmount}
          bill={bill}
          payerName={payerName}
          adjustmentSummary={adjustmentSummary}
          memberSummaries={shareMemberSummaries}
          breakdowns={shareBreakdowns}
          payeeNote={payeeNote}
          recordUrl={recordUrl}
          payers={
            multiPayer
              ? settlement.payers.map(p => ({ name: p.name, amount: p.amount }))
              : undefined
          }
        />
      )}
    </section>
  )
}
