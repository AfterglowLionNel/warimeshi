"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { BillingFields } from "./billing-fields"
import { BillBreakdown } from "./bill-breakdown"
import { billingSettingsSchema, calculateBill, type BillingSettings } from "@/lib/utils/billing"
import { menuHeaders } from "@/lib/menu/client"

export function BillingEditor({ tableId, value, version, orderSubtotal, onSaved }: {
  tableId: string; value: BillingSettings; version: number; orderSubtotal: number; onSaved: () => void
}) {
  const [draft, setDraft] = useState<{ value: BillingSettings; version: number } | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const parsed = draft && billingSettingsSchema.safeParse(draft.value)
  let nextBill: ReturnType<typeof calculateBill> | null = null
  if (parsed?.success) try { nextBill = calculateBill(orderSubtotal, parsed.data) } catch { /* display validation below */ }
  async function save() {
    if (!draft || !nextBill || busy || !confirmed) return
    setBusy(true); setError("")
    try {
      const response = await fetch(`/api/tables/${tableId}`, { method: "PATCH", headers: menuHeaders(), body: JSON.stringify({ billingSettings: draft.value, expectedBillingVersion: draft.version }), signal: AbortSignal.timeout(15000) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "設定を保存できませんでした。")
      setDraft(null); onSaved()
    } catch (e) { setError(e instanceof Error && e.name === "Error" ? e.message : "保存結果を確認できません。最新の設定を確認してから再試行してください。") }
    finally { setBusy(false) }
  }
  return <div className="space-y-4">
    <Button type="button" variant="outline" className="min-h-11" onClick={() => { setDraft({ value: { ...value }, version }); setConfirmed(false); setError("") }} disabled={busy}>税・お通しの設定を変更</Button>
    {draft && <form onSubmit={e => { e.preventDefault(); void save() }} className="space-y-5 border-t pt-5">
      <BillingFields value={draft.value} onChange={next => { setDraft({ ...draft, value: next }); setConfirmed(false) }} disabled={busy} prefix="edit-billing" />
      <p className="text-sm">現在の税込合計: {calculateBill(orderSubtotal, value).totalAmount.toLocaleString()}円</p>
      {nextBill ? <BillBreakdown bill={nextBill} /> : <p className="text-sm text-destructive">人数・単価・合計の範囲を確認してください。</p>}
      <label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} className="mt-1 size-5 shrink-0 accent-primary" />既存の注文にもこの設定を適用し、表示された合計へ変更します。</label>
      {draft.version !== version && <p role="alert" className="text-sm text-destructive">設定が更新されました。一度閉じて、最新の設定から変更してください。</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2"><Button type="submit" disabled={busy || !confirmed || !nextBill || draft.version !== version}>{busy ? "保存中…" : "変更を適用"}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(null)}>閉じる</Button></div>
    </form>}
  </div>
}
