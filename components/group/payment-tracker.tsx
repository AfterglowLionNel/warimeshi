"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { formatCurrency } from "@/lib/utils/format"
import { Checkbox } from "@/components/ui/checkbox"
import { toast } from "sonner"
import { getGuestToken } from "@/lib/guest/guest-session"
import { SettlementShareButton } from "./settlement-share-button"
import type { Order, TableMember } from "@/lib/types/group"
import type { Bill } from "@/lib/utils/billing"
import { BillBreakdown } from "./bill-breakdown"

interface PaymentData {
  id: string
  fromMemberId: string
  toMemberId: string
  fromName: string
  toName: string
  amount: number
  isPaid: boolean
  paidAt: string | null
}

interface PaymentTrackerProps {
  readOnly?: boolean
  isOwner?: boolean
  currentUserId: string
  tableId: string
  tableName: string
  eventDate?: string | null
  refreshTrigger?: number
  currentMemberId: string
  memberColorMap?: Record<string, string>
  members?: TableMember[]
  orders?: Order[]
  dirty?: boolean
  canSettle?: boolean
  payeeNote?: string | null
  recordUrl?: string | null
  // 幹事だけに渡す。記録のリンクの共有を始める・止める。
  onRecordChange?: (enabled: boolean) => Promise<void>
}

export function PaymentTracker({
  readOnly = false, isOwner = false, currentUserId,
  tableId,
  tableName,
  eventDate,
  refreshTrigger,
  currentMemberId,
  memberColorMap = {},
  members = [],
  orders = [],
  dirty = false,
  canSettle = false,
  payeeNote = null,
  recordUrl = null,
  onRecordChange,
}: PaymentTrackerProps) {
  const [fetchError, setFetchError] = useState(false)
  const [needsRecalculation, setNeedsRecalculation] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const generation = useRef(0)
  const [payments, setPayments] = useState<PaymentData[]>([])
  const [memberAmounts, setMemberAmounts] = useState<Record<string, number>>({})
  const [totalAmount, setTotalAmount] = useState(0)
  const [bill, setBill] = useState<Bill | null>(null)
  const [payerId, setPayerId] = useState<string | null>(null)
  const [payerName, setPayerName] = useState<string | null>(null)
  // 店に払った人。2人以上のときは、負担額と送金を分けて見せる。
  const [payers, setPayers] = useState<{ memberId: string; amount: number; name: string }[]>([])
  const [memberCount, setMemberCount] = useState(0)
  const [saved, setSaved] = useState<{
    exemptMemberId?: string | null
    funAdjustment?: { type: string; targetMemberId?: string; amount?: number }
  }>({})
  const [isLoading, setIsLoading] = useState(true)

  const getApiHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {}
    const guestToken = getGuestToken()
    if (guestToken) {
      headers["X-Guest-Token"] = guestToken
    }
    return headers
  }

  const fetchPayments = useCallback(async () => {
    const attempt = ++generation.current
    try {
      const res = await fetch(`/api/payments?tableId=${tableId}`, { headers: getApiHeaders(), signal: AbortSignal.timeout(15000) })
      if (!res.ok) throw new Error("fetch")
      if (res.ok) {
        const json = await res.json()
        if (attempt !== generation.current) return
        setSaved(json.settings ?? {})
        setFetchError(false)
        setNeedsRecalculation(!!json.needsRecalculation)
        setPayments(json.data || [])
        setMemberAmounts(json.memberAmounts || {})
        setTotalAmount(json.totalAmount || 0)
        setBill(json.bill ?? null)
        setPayerId(json.payerId || null)
        setPayerName(json.payerName || null)
        setPayers(Array.isArray(json.payers) ? json.payers : [])
        setMemberCount(json.memberCount || 0)
      }
    } catch {
      if (attempt === generation.current) setFetchError(true)
    } finally {
      if (attempt === generation.current) setIsLoading(false)
    }
  }, [tableId])

  const invalidate = useCallback(() => { generation.current++ }, [])
  useEffect(() => {
    void fetchPayments()
    return invalidate
  }, [fetchPayments, refreshTrigger, invalidate])

  const togglePaid = async (paymentId: string, isPaid: boolean) => {
    if (pending) return
    setPending(paymentId)
    try {
      const res = await fetch(`/api/payments/${paymentId}`, {
        method: "PATCH", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({ isPaid }),
      })

      if (!res.ok) {
        throw new Error((await res.json()).error || "更新に失敗しました")
      }

      await fetchPayments()
      toast.success(isPaid ? "支払い済み" : "未払いに戻しました")
    } catch (error) {
      toast.error(error instanceof Error && !["TypeError", "TimeoutError"].includes(error.name) ? error.message : "支払い状況を更新できません。最新の状態を確認してください。")
      await fetchPayments()
    } finally { setPending(null) }
  }

  if (isLoading) return <p role="status" className="note">支払い状況を確認中…</p>
  if (fetchError) return <div role="alert">
    支払い状況を取得できませんでした。
    <button className="action-link" onClick={fetchPayments}>再試行</button>
  </div>
  if (!payerId || totalAmount < 0) return canSettle ? null : <p>まだ会計が確定していません。</p>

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
  // Share button entries
  const multiPayer = payers.length > 1
  const paidByMember = new Map(payers.map((p) => [p.memberId, p.amount]))
  const shareEntries = payments.map((p) => ({
    memberName: p.fromName,
    amount: p.amount,
    isPaid: p.isPaid,
    ...(multiPayer ? { toName: p.toName } : {}),
  }))
  const canMark = (fromId: string, toId: string) => isOwner || fromId === currentMemberId || toId === currentMemberId || members.some(m => (m.id === fromId || m.id === toId) && !m.user_id && m.added_by_user_id === currentUserId)

  const displayMembers = members.length
    ? members.map((member) => ({ id: member.id, name: member.display_name }))
    : [
        { id: payerId, name: payerName || "不明" },
        ...payments.map((payment) => ({ id: payment.fromMemberId, name: payment.fromName })),
      ]

  const allMemberEntries = displayMembers
    .map((member) => ({
      id: member.id,
      name: member.name,
      amount: memberAmounts[member.id] || 0,
      isPayer: multiPayer ? paidByMember.has(member.id) : member.id === payerId,
    }))
    .sort((a, b) => Number(b.isPayer) - Number(a.isPayer) || b.amount - a.amount)

  const shareMembers = members.length
    ? members.map((member) => ({ id: member.id, name: member.display_name }))
    : allMemberEntries.map((entry) => ({ id: entry.id, name: entry.name }))

  const shareMemberSummaries = shareMembers.map((member) => ({
    memberName: member.name,
    amount: memberAmounts[member.id] || 0,
    isPayer: multiPayer ? paidByMember.has(member.id) : member.id === payerId,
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

  const paid = payments.filter(payment => payment.isPaid).length
  return (
    <section aria-label="確定した支払い" className="payment-tracker">
      <div className="receipt-row mb-2">
        <h2 className="title-2">{needsRecalculation ? "前回の支払い" : "支払い状況"}</h2>
        {payments.length > 0 && <span className="note" role="status">{paid} / {payments.length}件 支払い済み</span>}
      </div>
      {needsRecalculation && <p className="form-error" role="status">
        注文や参加者、会計の条件が変わりました。{canSettle
          ? "割り勘の設定を確認して、会計を更新してください。"
          : "幹事が会計を更新するまで、前回の金額が表示されます。"}
      </p>}
      {!multiPayer && <p className="note mb-2">{payerName}が店で{formatCurrency(totalAmount)}を立て替え</p>}
      {payments.length === 0 && <p className="py-3">参加者間の送金はありません。</p>}
      <ul>
        {payments.map(payment => {
          const allowed = !readOnly && (!needsRecalculation || payment.isPaid) && canMark(payment.fromMemberId, payment.toMemberId)
          return <li key={payment.id} className="fine-rule">
            <label className={`transfer-line ${allowed ? "editable" : ""}`}>
              <Checkbox
                aria-label={`${payment.fromName}から${payment.toName}への支払い済み`}
                disabled={!allowed || pending !== null} checked={payment.isPaid}
                onCheckedChange={checked => void togglePaid(payment.id, !!checked)} />
              <span>{payment.fromName} <span aria-hidden="true">→</span><span className="sr-only">から</span> {payment.toName}<span className="sr-only">へ</span>
                {payment.isPaid && <span className="paid-note">支払い済み</span>}
              </span>
              <strong>{payment.amount.toLocaleString("ja-JP")}円</strong>
            </label>
          </li>
        })}
      </ul>
      <details className="fine-rule mb-2">
        <summary className="field-disclosure">各自の負担額と内訳（{memberCount}人）</summary>
        <ul className="mb-4">
          {allMemberEntries.filter(entry => Object.hasOwn(memberAmounts, entry.id)).map(entry =>
            <li key={entry.id} className="receipt-row py-2">
              <span>{entry.name}{entry.isPayer && <small className="line-note">
                店に払った額 {formatCurrency(paidByMember.get(entry.id) ?? totalAmount)}</small>}</span>
              <strong>{entry.amount.toLocaleString("ja-JP")}円</strong>
            </li>)}
        </ul>
        {adjustmentSummary && <p className="note mb-2">{adjustmentSummary}</p>}
        {bill && <BillBreakdown bill={bill} />}
      </details>
      {dirty && !needsRecalculation && <p className="note mb-2">表示と共有には確定済みの金額を使います。</p>}
        {!needsRecalculation && <SettlementShareButton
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
          payers={multiPayer ? payers.map((p) => ({ name: p.name, amount: p.amount })) : undefined}
          onRecordChange={onRecordChange}
        />}
    </section>
  )
}
