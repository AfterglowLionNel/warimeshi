"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { formatCurrency } from "@/lib/utils/format"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Loader2, CreditCard } from "lucide-react"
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
  adjustmentSummary?: string | null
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
  adjustmentSummary = null,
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
      const res = await fetch(`/api/payments?tableId=${tableId}`, { headers: getApiHeaders() })
      if (!res.ok) throw new Error("fetch")
      if (res.ok) {
        const json = await res.json()
        if (attempt !== generation.current) return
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
      setIsLoading(false)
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
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({ isPaid }),
      })

      if (!res.ok) {
        throw new Error((await res.json()).error || "更新に失敗しました")
      }

      await fetchPayments()
      toast.success(isPaid ? "支払い済み" : "未払いに戻しました")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新に失敗しました")
    } finally { setPending(null) }
  }

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
        </CardContent>
      </Card>
    )
  }

  if (fetchError) return <div role="alert">支払い情報を取得できませんでした。<button onClick={fetchPayments}>再試行</button></div>

  if (!payerId || totalAmount < 0) {
    return null
  }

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

  const paymentByMemberId = new Map(payments.map((payment) => [payment.fromMemberId, payment]))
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
      payment: paymentByMemberId.get(member.id),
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

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">支払い</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {bill && <BillBreakdown bill={bill} />}
        {needsRecalculation && <p role="status" className="text-sm text-destructive">注文・メンバー・条件に変更があります。以下は前回の会計です。「この条件で会計を更新」で最新の負担額を確認してください。支払い済みの訂正はここで行えます。</p>}
        {multiPayer && (
          <>
            <h3 className="pt-1 text-sm font-semibold">各自の負担</h3>
            {allMemberEntries.map((entry) => (
              <div key={entry.id} className={`flex items-center gap-3 rounded-lg p-3 ${entry.isPayer ? "border-2 border-primary/50" : "border"}`} style={{ backgroundColor: memberColorMap[entry.id] || "#f8fafc" }}>
                {entry.isPayer ? <CreditCard className="h-4 w-4 flex-shrink-0 text-primary" /> : <span className="h-4 w-4 flex-shrink-0" />}
                <span className="min-w-0 flex-1 text-sm font-medium">
                  {entry.name}{entry.id === currentMemberId && " (あなた)"}
                  {entry.isPayer && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">店に払った額 {formatCurrency(paidByMember.get(entry.id) || 0)}</span>}
                </span>
                <span className="text-sm font-bold">{formatCurrency(entry.amount)}</span>
              </div>
            ))}
            <h3 className="pt-2 text-sm font-semibold">送金</h3>
            {payments.length === 0 && <p className="text-sm text-muted-foreground">送金はありません。</p>}
            {payments.map((payment) => (
              <div key={payment.id} className={`flex items-center gap-3 rounded-lg border p-3 ${payment.isPaid ? "opacity-60" : ""}`} style={{ backgroundColor: payment.isPaid ? "#f0fdf4" : "#f8fafc" }}>
                <Checkbox
                  aria-label={`${payment.fromName}から${payment.toName}への支払い済み`}
                  disabled={readOnly || pending !== null || (needsRecalculation && !payment.isPaid) || !canMark(payment.fromMemberId, payment.toMemberId)}
                  checked={payment.isPaid}
                  onCheckedChange={(checked) => togglePaid(payment.id, !!checked)}
                />
                <span className={`min-w-0 flex-1 text-sm font-medium ${payment.isPaid ? "text-muted-foreground line-through" : ""}`}>{payment.fromName} → {payment.toName}</span>
                <span className={`text-sm font-bold ${payment.isPaid ? "text-muted-foreground" : ""}`}>{formatCurrency(payment.amount)}</span>
              </div>
            ))}
          </>
        )}
        {!multiPayer && allMemberEntries.map((entry) => (
          <div
            key={entry.id}
            className={`flex items-center gap-3 p-3 rounded-lg ${
              entry.isPayer ? "border-2 border-primary/50" : "border"
            } ${entry.payment?.isPaid ? "opacity-60" : ""}`}
            style={{
              backgroundColor: entry.payment?.isPaid
                ? "#f0fdf4"
                : memberColorMap[entry.id] || "#f8fafc",
            }}
          >
            {entry.isPayer ? (
              <CreditCard className="h-4 w-4 text-primary flex-shrink-0" />
            ) : entry.payment ? (
              <Checkbox
                aria-label={`${entry.name}の支払い済み`}
                disabled={readOnly || pending !== null || (needsRecalculation && !entry.payment?.isPaid) || !canMark(entry.id, payerId)}
                checked={entry.payment?.isPaid || false}
                onCheckedChange={(checked) => entry.payment && togglePaid(entry.payment.id, !!checked)}
              />
            ) : (
              <span className="h-4 w-4 flex-shrink-0" />
            )}
            <span className={`flex-1 text-sm font-medium ${entry.payment?.isPaid ? "line-through text-muted-foreground" : ""}`}>
              {entry.name}
              {entry.id === currentMemberId && " (あなた)"}
            </span>
            <span className={`font-bold text-sm ${entry.isPayer ? "text-primary" : entry.payment?.isPaid ? "text-muted-foreground" : ""}`}>
              {formatCurrency(entry.amount)}
            </span>
          </div>
        ))}
        <p className="text-xs text-muted-foreground text-center pt-1">
          合計 {formatCurrency(totalAmount)} / {memberCount}人
        </p>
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
      </CardContent>
    </Card>
  )
}
