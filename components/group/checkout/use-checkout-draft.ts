import { useCallback, useEffect, useState } from "react"
import type { TableMember } from "@/lib/types/group"
import type { FunAdjustment } from "@/lib/utils/bill-adjustments"
import { useFunAdjustmentRoulette, type RouletteResult } from "../use-fun-adjustment-roulette"
import { useSettlement, type Settlement } from "../use-settlement"
import { keepValidAdjustment, readPaidAmounts } from "./draft-rules"

export type CheckoutDraft = ReturnType<typeof useCheckoutDraft>["draft"]

/** 割り方の下書き。保存済みの会計から読み込み、確定するまではこの画面の中だけで変わる。 */
export function useCheckoutDraft({
  tableId,
  active,
  paymentRefresh,
  members,
  currentMemberId,
  totalAmount,
}: {
  tableId: string
  active: boolean
  paymentRefresh: number
  members: TableMember[]
  currentMemberId: string
  totalAmount: number
}) {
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
  const roulette = useFunAdjustmentRoulette({
    active,
    members,
    exemptMemberId,
    onResult: handleRouletteResult,
  })

  // 読み込んだとき、または確定したときの内容。今の内容と違えば、確定していない変更がある。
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
  const settlement = useSettlement(tableId, active, paymentRefresh, dirty, applySettings)
  const settingsLoaded = !!settlement.saved && !settlement.failed && !settlement.loading
  useEffect(() => {
    if (settingsLoaded && baseline === null) setBaseline(draftKey)
  }, [settingsLoaded, baseline, draftKey])
  useEffect(() => {
    if (!members.some(member => member.id === payerId)) setPayerId(currentMemberId)
  }, [members, payerId, currentMemberId])

  const paid = readPaidAmounts(members, paidAmounts, totalAmount)
  const mainPayer = multiPayer
    ? [...paid.entries].sort((a, b) => b.amount - a.amount)[0]?.memberId
    : payerId
  useEffect(() => {
    setFunAdjustment(prev => keepValidAdjustment(prev, { members, exemptMemberId, mainPayer }))
  }, [members, mainPayer, exemptMemberId])
  useEffect(() => {
    if (exemptMemberId && !members.some(m => m.id === exemptMemberId)) setExemptMemberId(null)
  }, [exemptMemberId, members])

  return {
    settlement,
    settingsLoaded,
    draft: {
      payerId,
      setPayerId,
      multiPayer,
      setMultiPayer,
      paidAmounts,
      setPaidAmounts,
      paid,
      mainPayer,
      splitMode,
      setSplitMode,
      memberWeights,
      setMemberWeights,
      exemptMemberId,
      setExemptMemberId,
      funAdjustment,
      setFunAdjustment,
      roulette,
      dirty,
      markSaved: () => setBaseline(draftKey),
    },
  }
}
