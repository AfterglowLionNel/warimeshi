"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { NumberField } from "@/components/layout/controls"
import type { SoloOrder } from "@/lib/types/solo"
import type { SoloOrderChanges } from "@/lib/utils/solo-order"
import { formatYen } from "@/lib/utils/format"
import { orderTotal } from "@/lib/utils/money"

type Draft = { name: string; price: string; quantity: string }
const blank = { name: "", price: "", quantity: "1" }
type Props = {
  sessionId: string
  current: SoloOrder | null
  error: string | null
  onSave: (input: Required<SoloOrderChanges>) => Promise<boolean>
  onDelete: (order: SoloOrder) => Promise<boolean>
  onClose: () => void
}

function readDraft(key: string) {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || "null")
    if (
      data &&
      typeof data.name === "string" &&
      typeof data.price === "string" &&
      typeof data.quantity === "string"
    ) {
      return data as Draft
    }
  } catch {
    /* Draft storage is optional. */
  }
  return blank
}

export function SoloOrderForm({ sessionId, current, error, onSave, onDelete, onClose }: Props) {
  const key = "wm-solo-order:" + sessionId
  const [draft, set] = useState<Draft>(() =>
    current
      ? {
          name: current.itemName,
          price: String(current.unitPrice),
          quantity: String(current.quantity),
        }
      : readDraft(key),
  )
  const posting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [attempted, setAttempted] = useState(false)
  useEffect(() => {
    if (!current)
      try {
        sessionStorage.setItem(key, JSON.stringify(draft))
      } catch {
        /* Keep the form in memory. */
      }
  }, [key, current, draft])

  const unitPrice = /^\d+$/.test(draft.price) ? Number(draft.price) : NaN
  const quantity = /^\d+$/.test(draft.quantity) ? Number(draft.quantity) : NaN
  let subtotal: number | null = null
  let reason = ""
  try {
    subtotal = orderTotal(unitPrice, quantity)
  } catch (failure) {
    if (draft.price && draft.quantity && failure instanceof Error) reason = failure.message
  }
  async function submit(event: FormEvent, remove = false) {
    event.preventDefault()
    if (posting.current || (!remove && subtotal == null)) return
    posting.current = true
    setBusy(true)
    setAttempted(true)
    try {
      const success =
        remove && current
          ? await onDelete(current)
          : await onSave({ itemName: draft.name.trim(), unitPrice, quantity })
      if (success) {
        if (!current)
          try {
            sessionStorage.removeItem(key)
          } catch {
            /* optional */
          }
        onClose()
      }
    } finally {
      posting.current = false
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open && !posting.current) onClose()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{current ? "注文を編集" : "注文を追加"}</DialogTitle>
        <DialogDescription className="sr-only">品名、単価、数量を入力します。</DialogDescription>
        <form onSubmit={submit}>
          <fieldset className="space-y-4" disabled={busy}>
            <div>
              <label className="block mb-1.5 font-semibold" htmlFor="solo-item">
                品名 <span className="note font-normal">任意</span>
              </label>
              <input
                id="solo-item"
                className="straight-input"
                maxLength={200}
                placeholder="例　焼きおにぎり"
                value={draft.name}
                onChange={e => set({ ...draft, name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-3">
              <div>
                <label className="block mb-1.5 font-semibold" htmlFor="solo-price">
                  単価
                </label>
                <NumberField
                  id="solo-price"
                  placeholder="300"
                  value={draft.price}
                  required
                  onChange={price => set({ ...draft, price })}
                />
              </div>
              <div>
                <label className="block mb-1.5 font-semibold" htmlFor="solo-quantity">
                  数量
                </label>
                <NumberField
                  id="solo-quantity"
                  unit=""
                  value={draft.quantity}
                  required
                  onChange={quantity => set({ ...draft, quantity })}
                />
              </div>
            </div>
            {reason ? (
              <p role="alert" className="form-error">
                {reason}
              </p>
            ) : (
              <p className="receipt-row" aria-live="polite">
                <span>小計</span>
                <strong>{subtotal == null ? "—" : formatYen(subtotal)}</strong>
              </p>
            )}
            {attempted && error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button type="submit" className="main-action w-full" disabled={subtotal == null}>
              {busy ? "保存中…" : current ? "変更を保存" : "注文を追加"}
            </button>
            {current && (
              <button
                type="button"
                className="action-link w-full"
                onClick={e => void submit(e, true)}
              >
                <Trash2 size={16} aria-hidden />
                この注文を削除
              </button>
            )}
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  )
}
