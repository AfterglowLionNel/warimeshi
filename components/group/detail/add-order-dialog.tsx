"use client"

import { useEffect, useId, useRef, useState } from "react"
import type React from "react"
import { Check, Plus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { menuHeaders } from "@/lib/menu/client"
import type { TableMember } from "@/lib/types/group"
import { formatCurrency } from "@/lib/utils/format"
import { allocateYen, orderTotal } from "@/lib/utils/money"

type Draft = { itemName: string; unitPrice: string; quantity: string; selected: string[]; pending?: { requestId: string; payload: string; at: number } }
// 送信結果が分からないまま残った再送用の ID は、この時間を過ぎたら捨てる。
const PENDING_TTL_MS = 15 * 60 * 1000

function readDraft(key: string): Draft | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) || "null") as Partial<Draft> | null
    if (!raw || typeof raw !== "object") return null
    return {
      itemName: typeof raw.itemName === "string" ? raw.itemName : "",
      unitPrice: typeof raw.unitPrice === "string" ? raw.unitPrice : "",
      quantity: typeof raw.quantity === "string" ? raw.quantity : "1",
      selected: Array.isArray(raw.selected) ? raw.selected.filter((id): id is string => typeof id === "string") : [],
      pending: raw.pending && typeof raw.pending.requestId === "string" && typeof raw.pending.payload === "string" && Date.now() - Number(raw.pending.at) < PENDING_TTL_MS ? raw.pending : undefined,
    }
  } catch { return null }
}

/** 手入力の注文を1件足す。入力と再送用の ID はタブ内に残し、再読込や誤って閉じたあとも続きから送れる。 */
export function AddOrderDialog({ open, onOpenChange, tableId, userId, currentMemberId, members, taxMode, billingVersion, onSaved, returnFocusRef }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tableId: string
  userId: string
  currentMemberId: string
  members: TableMember[]
  taxMode: "included" | "excluded"
  billingVersion: number
  onSaved: () => void | Promise<void>
  returnFocusRef?: React.RefObject<HTMLElement | null>
}) {
  const draftKey = `wm-order-draft:${tableId}:${userId}`
  const fieldId = useId()
  const [selected, setSelected] = useState<string[]>([currentMemberId])
  const [itemName, setItemName] = useState("")
  const [unitPrice, setUnitPrice] = useState("")
  const [quantity, setQuantity] = useState("1")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [restored, setRestored] = useState(false)
  const pending = useRef<Draft["pending"]>(undefined)
  const busy = useRef(false)

  useEffect(() => {
    const draft = readDraft(draftKey)
    if (draft) {
      setItemName(draft.itemName); setUnitPrice(draft.unitPrice); setQuantity(draft.quantity || "1")
      if (draft.selected.length) setSelected(draft.selected)
      pending.current = draft.pending
    }
    setRestored(true)
  }, [draftKey])

  useEffect(() => {
    if (!restored) return
    try {
      if (!itemName && !unitPrice && quantity === "1" && !pending.current && selected.length === 1 && selected[0] === currentMemberId) sessionStorage.removeItem(draftKey)
      else sessionStorage.setItem(draftKey, JSON.stringify({ itemName, unitPrice, quantity, selected, pending: pending.current } satisfies Draft))
    } catch { /* 保存できない環境では、画面を開いている間だけ保持する */ }
  }, [restored, draftKey, itemName, unitPrice, quantity, selected, currentMemberId])

  // 外された参加者は選択から除く。誰も残らなければ自分に戻す。
  const memberIds = members.map(m => m.id)
  const active = selected.filter(id => memberIds.includes(id))
  const chosen = active.length ? active : memberIds.includes(currentMemberId) ? [currentMemberId] : []

  const price = /^\d+$/.test(unitPrice) ? Number(unitPrice) : NaN
  const qty = /^\d+$/.test(quantity) ? Number(quantity) : NaN
  let shares: number[] | null = null
  if (chosen.length > 1 && Number.isFinite(price) && Number.isFinite(qty)) {
    try { shares = allocateYen(orderTotal(price, qty), chosen.map(() => 1)) } catch { shares = null }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy.current) return
    try { orderTotal(price, qty) } catch { toast.error("単価・数量・合計額を確認してください"); return }
    if (chosen.length === 0) { toast.error("メンバーを選択してください"); return }

    busy.current = true
    setIsSubmitting(true)
    try {
      const orders = [{
        table_id: tableId,
        member_id: chosen[0],
        ...(chosen.length > 1 ? { member_ids: chosen } : {}),
        item_name: itemName.trim() || null,
        unit_price: price,
        quantity: qty,
        line_total: price * qty,
        billing_version: billingVersion,
      }]
      const payload = JSON.stringify(orders)
      if (pending.current && pending.current.payload !== payload) {
        throw new Error("前の送信結果が未確認です。一覧を確認し、同じ入力で再送してください。")
      }
      pending.current ??= { requestId: crypto.randomUUID(), payload, at: Date.now() }
      try { sessionStorage.setItem(draftKey, JSON.stringify({ itemName, unitPrice, quantity, selected: chosen, pending: pending.current } satisfies Draft)) } catch { /* 上と同じ */ }
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: menuHeaders(),
        body: JSON.stringify({ requestId: pending.current.requestId, orders }),
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500) pending.current = undefined
        throw new Error((await res.json().catch(() => ({}))).error || "注文を保存できませんでした")
      }
      pending.current = undefined
      setItemName(""); setUnitPrice(""); setQuantity("1")
      try { sessionStorage.removeItem(draftKey) } catch { /* 上と同じ */ }
      onOpenChange(false)
      toast.success("注文を追加しました")
      await onSaved()
    } catch (error) {
      console.error("Error adding order:", error)
      toast.error(error instanceof Error && error.name !== "TimeoutError" && error.name !== "TypeError" ? error.message : "保存結果を確認できません。入力を保持しています。同じ内容で再送してください。")
    } finally {
      busy.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[calc(100dvh-1rem)] max-w-md flex-col gap-0 overflow-hidden p-0"
        onCloseAutoFocus={(event) => { if (returnFocusRef?.current) { event.preventDefault(); returnFocusRef.current.focus() } }}
      >
        <DialogHeader className="border-b px-5 py-4 pr-12 text-left">
          <DialogTitle>注文を追加</DialogTitle>
          <DialogDescription>メンバー・商品名・{taxMode === "excluded" ? "税抜" : "税込"}の金額を入力。複数人を選ぶと合計をシェアします。</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
            <div role="group" aria-labelledby={`${fieldId}-members`}>
              <div id={`${fieldId}-members`} className="text-sm font-medium">メンバーを選択 *</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {members.map((m) => {
                  const isSelected = chosen.includes(m.id)
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={isSelected}
                      className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors ${
                        isSelected
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-[var(--wm-line-strong)] bg-card text-[var(--wm-ink-2)] hover:border-primary/50"
                      }`}
                      onClick={() => {
                        // 最後の1人は外さない。誰の注文でもない状態を作らないため。
                        if (isSelected && chosen.length === 1) return
                        setSelected(isSelected ? chosen.filter((id) => id !== m.id) : [...chosen, m.id])
                      }}
                    >
                      {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                      {m.display_name}
                      {m.is_guest && " (ゲスト)"}
                    </button>
                  )
                })}
              </div>
              <Button type="button" variant="ghost" size="sm" className="mt-1 text-xs" onClick={() => setSelected(memberIds)}>
                全員選択
              </Button>
              {shares && (
                <p className="mt-1 text-xs text-muted-foreground">
                  1人あたり: {shares[0] === shares[shares.length - 1] ? formatCurrency(shares[0]) : `${formatCurrency(shares[shares.length - 1])}〜${formatCurrency(shares[0])}`}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor={`${fieldId}-name`} className="text-sm">商品名（任意）</Label>
              <Input id={`${fieldId}-name`} placeholder="例: ビール" maxLength={200} value={itemName} onChange={(e) => setItemName(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor={`${fieldId}-price`} className="text-sm">金額 *</Label>
                <Input
                  id={`${fieldId}-price`}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  placeholder="500"
                  required
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value.replace(/[^\d]/g, ""))}
                />
              </div>
              <div>
                <Label htmlFor={`${fieldId}-qty`} className="text-sm">数量</Label>
                <Input
                  id={`${fieldId}-qty`}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value.replace(/[^\d]/g, ""))}
                />
              </div>
            </div>
          </div>
          <div className="border-t px-5 py-3">
            <Button type="submit" className="min-h-11 w-full" disabled={isSubmitting}>
              <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
              {isSubmitting ? "追加中…" : "追加"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
