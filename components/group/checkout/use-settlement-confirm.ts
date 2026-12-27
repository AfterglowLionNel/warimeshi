import { useState } from "react"
import { toast } from "sonner"
import { menuHeaders } from "@/lib/menu/client"
import type { TableMember } from "@/lib/types/group"
import { useSettlementPreview, type Settlement } from "../use-settlement"
import type { CheckoutDraft } from "./use-checkout-draft"

export type SettlementConfirm = ReturnType<typeof useSettlementConfirm>

export function settlementRequest(tableId: string, draft: CheckoutDraft) {
  return JSON.stringify({
    tableId,
    payerId: draft.mainPayer,
    splitMode: draft.splitMode,
    memberWeights: draft.splitMode === "weighted" ? draft.memberWeights : {},
    exemptMemberId: draft.exemptMemberId,
    funAdjustment: draft.funAdjustment,
    ...(draft.multiPayer ? { payers: draft.paid.entries } : {}),
  })
}

/** 負担額を計算して見せ、同じ内容を確定する。計算のあとに注文や参加者が変わったら確定させない。 */
export function useSettlementConfirm({
  request,
  saved,
  paymentRefresh,
  members,
  totalAmount,
  onSaved,
  refresh,
}: {
  /** 計算と確定に送る内容。まだ送れないときは null */
  request: string | null
  saved: Settlement | null
  paymentRefresh: number
  members: TableMember[]
  totalAmount: number
  onSaved: () => void
  refresh: () => void
}) {
  const [saving, setSaving] = useState(false)
  const { preview, error, pending } = useSettlementPreview(request, saved?.revision, paymentRefresh)
  const conflicts = !!preview?.paidConflicts.length
  const outOfSync =
    !!preview &&
    (preview.totalAmount !== totalAmount ||
      preview.members.length !== members.length ||
      preview.members.some((m, index) => m.id !== members[index]?.id))
  const ready = !!preview && !outOfSync && !conflicts && !saving && !!request

  async function confirm() {
    if (!ready || !preview || !saved) return
    setSaving(true)
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        body: request,
        signal: AbortSignal.timeout(15000),
        headers: {
          ...menuHeaders(),
          "X-Settlement-Snapshot": preview.snapshot,
          "X-Settlement-Revision": saved.revision,
        },
      })
      if (!res.ok) throw new Error((await res.json()).error || "会計を更新できませんでした")
      onSaved()
      toast.success(saved.payerId ? "会計を更新しました" : "会計を確定しました")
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
      setSaving(false)
      refresh()
    }
  }

  return { preview, error, pending, conflicts, outOfSync, ready, saving, confirm }
}
