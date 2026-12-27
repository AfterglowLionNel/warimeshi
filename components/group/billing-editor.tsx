"use client"

import { useState } from "react"
import { Pencil } from "lucide-react"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { BillingFields } from "./billing-fields"
import { BillBreakdown } from "./bill-breakdown"
import { billingSettingsSchema, calculateBill, type BillingSettings } from "@/lib/utils/billing"
import { formatYen } from "@/lib/utils/format"
import { menuHeaders } from "@/lib/menu/client"

export function BillingEditor({
  tableId,
  value,
  version,
  orderSubtotal,
  memberCount,
  onSaved,
  compact,
}: {
  tableId: string
  value: BillingSettings
  version: number
  orderSubtotal: number
  memberCount: number
  onSaved: () => void
  compact?: boolean
}) {
  const [draft, setDraft] = useState<{ value: BillingSettings; version: number } | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const parsed = draft && billingSettingsSchema.safeParse(draft.value)
  let nextBill: ReturnType<typeof calculateBill> | null = null
  if (parsed?.success)
    try {
      nextBill = calculateBill(orderSubtotal, parsed.data, memberCount)
    } catch {
      /* 金額の上限を下に表示 */
    }
  const changed =
    draft &&
    Object.keys(value).some(
      key => draft.value[key as keyof BillingSettings] !== value[key as keyof BillingSettings],
    )
  async function save() {
    if (!draft || !nextBill || busy || !changed || draft.version !== version) return
    setBusy(true)
    setError("")
    try {
      const response = await fetch(`/api/tables/${tableId}`, {
        method: "PATCH",
        headers: menuHeaders(),
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          billingSettings: draft.value,
          expectedBillingVersion: draft.version,
          expectedBill: { orderSubtotal, memberCount },
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        if (response.status === 409) onSaved()
        throw new Error(result.error || "設定を保存できませんでした。")
      }
      setDraft(null)
      onSaved()
      toast.success("料金設定を更新しました")
    } catch (e) {
      setError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "保存結果を確認できません。最新の設定を確認してください。",
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open={!!draft}
      onOpenChange={open => {
        if (busy) return
        setDraft(open ? { value, version } : null)
        setError("")
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className={compact ? "action-link" : "outline-action"}
          aria-label={compact ? "料金設定を変更（税・お通し・テーブルチャージ）" : undefined}
        >
          <Pencil size={14} aria-hidden />
          {compact ? "料金設定" : "税・お通し・チャージを変更"}
        </button>
      </DialogTrigger>
      {draft && (
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle>税・お通し・チャージ</DialogTitle>
            <DialogDescription>
              {memberCount}人 ・ 現在の合計{" "}
              {formatYen(calculateBill(orderSubtotal, value, memberCount).totalAmount)}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={e => {
              e.preventDefault()
              void save()
            }}
            className="space-y-4"
          >
            <BillingFields
              value={draft.value}
              onChange={next => {
                setDraft({ ...draft, value: next })
                setError("")
              }}
              disabled={busy}
              prefix="edit-billing"
            />
            {nextBill ? (
              <div className="fine-rule pt-3" aria-live="polite">
                <BillBreakdown bill={nextBill} />
              </div>
            ) : (
              <p className="form-error">金額が上限を超えています。</p>
            )}
            {draft.version !== version ? (
              <p role="alert" className="form-error">
                料金設定が変わりました。閉じて最新の金額を確認してください。
              </p>
            ) : (
              error && (
                <p role="alert" className="form-error">
                  {error}
                </p>
              )
            )}
            <div className="flex gap-3">
              <button
                type="button"
                className="plain-action"
                disabled={busy}
                onClick={() => setDraft(null)}
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="main-action flex-1"
                disabled={busy || !changed || !nextBill || draft.version !== version}
              >
                {busy ? "保存中…" : "変更を適用"}
              </button>
            </div>
          </form>
        </DialogContent>
      )}
    </Dialog>
  )
}
