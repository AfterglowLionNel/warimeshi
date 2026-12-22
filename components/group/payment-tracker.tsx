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
import { BillBreakdown } from "./bill-breakdown"
import type { Preview, SavedPayment, Settlement } from "./use-settlement"

interface PaymentTrackerProps {
  settlement: Settlement
  preview?: Preview
  showDraft: boolean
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
  settlement, preview, showDraft, readOnly, isOwner, currentUserId,
  tableName, eventDate, currentMemberId, memberColorMap, members,
  orders, canSettle, payeeNote, recordUrl, refresh,
}: PaymentTrackerProps) {
  const [pending, setPending] = useState<string | null>(null)
  const togglePaid = async (paymentId: string, isPaid: boolean) => {
    if (pending) return
    setPending(paymentId)
    try {
      const token = getGuestToken()
      const res = await fetch(`/api/payments/${paymentId}`, {
        method: "PATCH", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json", ...(token ? { "X-Guest-Token": token } : {}) },
        body: JSON.stringify({ isPaid }),
      })
      if (res.status === 404) throw new Error("この支払いは変更されました。最新の金額と支払い先を確認してください。")
      if (!res.ok) throw new Error((await res.json()).error || "更新に失敗しました")
      toast.success(isPaid ? "支払い済みにしました" : "未払いに戻しました")
    } catch (error) {
      toast.error(error instanceof Error && error.name === "Error" ? error.message : "支払い状況を確認できません。最新の状態を確認してください。")
    } finally {
      refresh()
      setPending(null)
    }
  }
  const { settings: saved, needsRecalculation, payerName } = settlement
  const { memberAmounts, totalAmount, bill, payers } = preview ?? settlement
  const stale = !preview && (showDraft || needsRecalculation)
  const nameMap = new Map(members.map(m => [m.id, m.display_name]))
  for (const m of preview?.members ?? []) nameMap.set(m.id, m.displayName)
  const name = (id: string) => nameMap.get(id) ?? "不明"
  const payments: SavedPayment[] = preview ? preview.transfers.map(({ from, to, amount }) => {
    const prior = settlement.data.find(p => p.fromMemberId === from && p.toMemberId === to && p.amount === amount)
    return { id: `${from}:${to}`, fromMemberId: from, toMemberId: to, amount,
      fromName: name(from), toName: name(to), isPaid: !!prior?.isPaid, paidAt: prior?.paidAt ?? null }
  }) : settlement.data
  const canMark = (p: SavedPayment) => !readOnly && (isOwner || p.fromMemberId === currentMemberId || p.toMemberId === currentMemberId ||
    members.some(m => (m.id === p.fromMemberId || m.id === p.toMemberId) && !m.user_id && m.added_by_user_id === currentUserId))
  const mine = myPayment(payments, currentMemberId)
  const direct = payments.filter(p => p.fromMemberId === currentMemberId && !p.isPaid)
  const paid = payments.filter(payment => payment.isPaid).length
  const paidByMember = new Map(payers.map(p => [p.memberId, p.amount]))
  const multiPayer = payers.length > 1
  const shareMembers = Array.from(nameMap, ([id, name]) => ({ id, name })).filter(m => Object.hasOwn(memberAmounts, m.id))
  const shareEntries = payments.map(p => ({
    memberName: p.fromName, amount: p.amount, isPaid: p.isPaid, ...(multiPayer ? { toName: p.toName } : {}),
  }))
  const target = members.find(member => member.id === saved.funAdjustment?.targetMemberId)
  const exempt = members.find(member => member.id === saved.exemptMemberId)
  const adjustment = saved.funAdjustment
  const adjustmentSummary = [
    exempt && `${exempt.display_name} は支払い0円`,
    target && adjustment && adjustment.type !== "none" &&
      target.display_name + (adjustment.type === "full_burden_roulette" ? " が全額担当" :
        adjustment.type === "remainder_roulette" ? " が100円未満の端数を担当" :
          ` が${adjustment.amount ?? 500}円引き`),
  ].filter(Boolean).join(" / ") || null
  const shareMemberSummaries = shareMembers.map((member) => ({
    memberName: member.name,
    amount: memberAmounts[member.id] || 0,
    isPayer: paidByMember.has(member.id),
    color: memberColorMap[member.id],
  }))

  const shareBreakdowns = shareMembers.map((member) => {
    const memberOrders = orders
      .filter((order) => order.member_id === member.id && !order.deleted_at)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())

    return {
      memberName: member.name || "不明",
      totalAmount: memberOrders.reduce((sum, order) => sum + order.line_total, 0),
      color: memberColorMap[member.id],
      items: memberOrders.map((order) => ({
        itemName: order.item_name || "名称なし",
        quantity: order.quantity,
        amount: order.line_total,
      })),
    }
  })

  const canShare = !preview && !stale && !!settlement.payerId
  if (!preview && !settlement.payerId) return canSettle ? null : <p>まだ会計が確定していません。</p>

  return <section aria-label={preview ? "確定前の金額" : "確定した支払い"} className="payment-tracker">
    {stale ? <p className="form-error" role="status">
      {needsRecalculation ? "注文や参加者、会計の条件が変わりました。" : "割り方を変更中です。"}
      {canSettle ? "下の金額は前回の会計です。" : "幹事が更新するまで前回の会計を表示します。"}
    </p> : <div className="receipt my-transfer" aria-live="polite" aria-atomic="true">
      <div className="receipt-row note">
        <span>{name(currentMemberId)}（あなた）</span>
        {preview ? <b>確定前</b> : mine.total > 0 && <span>{mine.paid} / {mine.total}件 {mine.pay ? "支払い済み" : "受け取り済み"}</span>}
      </div>
      <div className={totalAmount >= 10_000_000 ? "receipt-row personal-amount large-amounts" : "receipt-row personal-amount"}>
        <strong>{mine.label}</strong>
        {mine.amount > 0 && <Yen amount={mine.amount} />}
      </div>
      {!preview && direct.length === 1 && canMark(direct[0]) &&
        <button type="button" className="outline-action w-full mt-2" disabled={!!pending}
          onClick={() => void togglePaid(direct[0].id, true)}>支払い済みにする</button>}
    </div>}
    {!!preview?.paidConflicts.length && <div className="payment-warning" role="alert">
      <strong>支払い済みの記録と金額が合いません。</strong>
      <p className="note">割り方を見直してください。チェックが間違っていたときだけ、未払いに戻せます。</p>
      {preview.paidConflicts.map(row => {
        const old = settlement.data.find(p => p.fromMemberId === row.fromMemberId && p.toMemberId === row.toMemberId && p.isPaid)
        const line = `${name(row.fromMemberId)} → ${name(row.toMemberId)} ${formatYen(row.paidAmount)}`
        return <div className="flex flex-wrap items-center justify-between gap-x-2" key={line}>
          <span>{line}（変更後 {formatYen(row.nextAmount)}）</span>
          {old && canMark(old) && <ConfirmAction title="未払いに戻しますか？" detail={line + " の支払い済みのチェックを外します。"}
            action="未払いに戻す" onConfirm={() => void togglePaid(old.id, false)}>
            <button className="action-link" disabled={!!pending}>未払いに戻す</button>
          </ConfirmAction>}
        </div>
      })}
    </div>}
    <div className="receipt-row tracker-heading">
      <h2 className="title-2">{stale ? "前回の支払い" : "みんなの支払い"}</h2>
      {payments.length > 0 && <span className="note">{preview ? "プレビュー" : `${paid} / ${payments.length}件 支払い済み`}</span>}
    </div>
    {payments.length === 0 && <p className="py-3">参加者間の送金はありません。</p>}
    <ul>
      {payments.map(p => {
        const self = p.fromMemberId === currentMemberId || p.toMemberId === currentMemberId
        const allowed = !preview && canMark(p) && (!stale || (needsRecalculation && p.isPaid))
        return <li className="fine-rule" key={p.id}>
          <label className={`transfer-line${allowed ? " editable" : ""}${self ? " involved" : ""}`}>
            {!preview && <Checkbox aria-label={`${p.fromName}から${p.toName}への支払い済み`}
              disabled={!allowed || !!pending} checked={p.isPaid}
              onCheckedChange={checked => void togglePaid(p.id, !!checked)} />}
            <span>{p.fromName} <span aria-hidden>→</span><span className="sr-only">から</span> {p.toName}<span className="sr-only">へ</span>
              {p.isPaid && <span className="paid-note">支払い済み</span>}
            </span>
            <strong>{formatYen(p.amount)}</strong>
          </label>
        </li>
      })}
    </ul>
    <h2 className="title-2 tracker-heading">各自の負担</h2>
    <table className={totalAmount >= 10_000_000 ? "burdens large-amounts" : "burdens"}>
      <thead><tr><th scope="col">名前</th><th scope="col">負担額</th><th scope="col">立替額</th></tr></thead>
      <tbody>{shareMembers.map(m => <tr key={m.id}>
        <th scope="row">{m.name}{m.id === currentMemberId && <small>（あなた）</small>}</th>
        <td>{formatYen(memberAmounts[m.id])}</td>
        <td>{formatYen(paidByMember.get(m.id) ?? 0)}</td>
      </tr>)}</tbody>
      <tfoot><tr><th scope="row">合計</th><td>{formatYen(totalAmount)}</td><td>{formatYen(totalAmount)}</td></tr></tfoot>
    </table>
    {!preview && adjustmentSummary && <p className="note mb-2">{adjustmentSummary}</p>}
    {bill && (bill.coverCount > 0 || bill.taxMode === "excluded") && <BillBreakdown bill={bill} />}
    {canShare && <SettlementShareButton tableName={tableName} eventDate={eventDate}
      perPerson={memberAmounts[currentMemberId] || 0} entries={shareEntries} totalAmount={totalAmount} bill={bill}
      payerName={payerName} adjustmentSummary={adjustmentSummary} memberSummaries={shareMemberSummaries}
      breakdowns={shareBreakdowns} payeeNote={payeeNote} recordUrl={recordUrl}
      payers={multiPayer ? settlement.payers.map(p => ({ name: p.name, amount: p.amount })) : undefined} />}
  </section>
}
