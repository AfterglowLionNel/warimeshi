"use client"

import { useEffect, useId, useRef, useState } from "react"
import type React from "react"
import { Check, Plus } from "lucide-react"
import { toast } from "sonner"
import { NumberField, ConfirmAction } from "@/components/layout/controls"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import { menuHeaders } from "@/lib/menu/client"
import type { Order, TableMember } from "@/lib/types/group"
import { formatYen } from "@/lib/utils/format"
import { allocateYen, orderTotal } from "@/lib/utils/money"

type Draft = {
  itemName: string
  unitPrice: string
  quantity: string
  selected: string[]
  share?: boolean
  pending?: { requestId: string; payload: string; at: number }
}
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
      selected: Array.isArray(raw.selected)
        ? raw.selected.filter((id): id is string => typeof id === "string")
        : [],
      share: raw.share === true,
      pending:
        raw.pending &&
        typeof raw.pending.requestId === "string" &&
        typeof raw.pending.payload === "string" &&
        Date.now() - Number(raw.pending.at) < PENDING_TTL_MS
          ? raw.pending
          : undefined,
    }
  } catch {
    return null
  }
}

/** 手入力の注文を1件足す。入力と再送用の ID はタブ内に残し、再読込や誤って閉じたあとも続きから送れる。 */
export function AddOrderDialog({
  open,
  onOpenChange,
  tableId,
  userId,
  currentMemberId,
  members,
  recent,
  taxMode,
  billingVersion,
  onSaved,
  returnFocusRef,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tableId: string
  userId: string
  currentMemberId: string
  members: TableMember[]
  recent: Order[]
  taxMode: "included" | "excluded"
  billingVersion: number
  onSaved: () => void | Promise<void>
  returnFocusRef?: React.RefObject<HTMLElement | null>
}) {
  const draftKey = `wm-order-draft:${tableId}:${userId}`
  const fieldId = useId()
  const [selected, setSelected] = useState<string[]>([currentMemberId])
  const [share, setShare] = useState(false)
  const [error, setError] = useState("")
  const [uncertain, setUncertain] = useState(false)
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
      setItemName(draft.itemName)
      setUnitPrice(draft.unitPrice)
      setQuantity(draft.quantity || "1")
      if (draft.selected.length) setSelected(draft.selected)
      setShare(!!draft.share || draft.selected.length > 1)
      setUncertain(!!draft.pending)
      pending.current = draft.pending
    }
    setRestored(true)
  }, [draftKey])

  useEffect(() => {
    if (!restored) return
    try {
      if (
        !share &&
        !itemName &&
        !unitPrice &&
        quantity === "1" &&
        !pending.current &&
        selected.length === 1 &&
        selected[0] === currentMemberId
      )
        sessionStorage.removeItem(draftKey)
      else
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({
            itemName,
            unitPrice,
            quantity,
            selected,
            share,
            pending: pending.current,
          } satisfies Draft),
        )
    } catch {
      /* 保存できない環境では、画面を開いている間だけ保持する */
    }
  }, [
    restored,
    draftKey,
    itemName,
    unitPrice,
    quantity,
    selected,
    currentMemberId,
    share,
    uncertain,
  ])

  const memberIds = members.map(m => m.id)
  const chosen = selected.filter(id => memberIds.includes(id))
  const removed = chosen.length !== selected.length
  const price = /^\d+$/.test(unitPrice) ? Number(unitPrice) : NaN
  const qty = /^\d+$/.test(quantity) ? Number(quantity) : NaN
  let total: number | null = null
  let amountError = ""
  try {
    total = orderTotal(price, qty)
  } catch (cause) {
    if (unitPrice && quantity)
      amountError = cause instanceof RangeError ? cause.message : "単価と数量を確認してください。"
  }
  const shares =
    share && chosen.length > 1 && total !== null
      ? allocateYen(
          total,
          chosen.map(() => 1),
        )
      : []
  const suggestions = new Map<string, number>()
  for (const order of recent) {
    if (!order.item_name || suggestions.has(order.item_name)) continue
    const unit = order.shared_group_id ? order.source_unit_price : order.unit_price
    if (unit != null) suggestions.set(order.item_name, unit)
    if (suggestions.size === 3) break
  }

  function choose(id: string) {
    setSelected(
      !share
        ? [id]
        : chosen.includes(id)
          ? chosen.filter(member => member !== id)
          : [...chosen, id],
    )
    setError("")
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy.current) return
    if (total == null) {
      setError(amountError || "単価と数量を入力してください。")
      return
    }
    if (removed || chosen.length < (share ? 2 : 1)) {
      setError(share ? "シェアする人を2人以上選んでください。" : "注文する人を選んでください。")
      return
    }
    setError("")

    busy.current = true
    setIsSubmitting(true)
    try {
      const orders = [
        {
          table_id: tableId,
          member_id: chosen[0],
          ...(chosen.length > 1 ? { member_ids: chosen } : {}),
          item_name: itemName.trim() || null,
          unit_price: price,
          quantity: qty,
          line_total: price * qty,
          billing_version: billingVersion,
        },
      ]
      const payload = JSON.stringify(orders)
      if (pending.current && pending.current.payload !== payload) {
        throw new Error("前の送信結果が未確認です。一覧を確認し、同じ入力で再送してください。")
      }
      pending.current ??= { requestId: crypto.randomUUID(), payload, at: Date.now() }
      try {
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({
            itemName,
            unitPrice,
            quantity,
            selected: chosen,
            share,
            pending: pending.current,
          } satisfies Draft),
        )
      } catch {
        /* 上と同じ */
      }
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: menuHeaders(),
        body: JSON.stringify({ requestId: pending.current.requestId, orders }),
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500) {
          pending.current = undefined
          setUncertain(false)
          try {
            sessionStorage.setItem(
              draftKey,
              JSON.stringify({ itemName, unitPrice, quantity, selected: chosen, share }),
            )
          } catch {
            /* optional storage */
          }
        }
        throw new Error((await res.json().catch(() => ({}))).error || "注文を保存できませんでした")
      }
      pending.current = undefined
      setUncertain(false)
      setItemName("")
      setUnitPrice("")
      setQuantity("1")
      try {
        sessionStorage.removeItem(draftKey)
      } catch {
        /* 上と同じ */
      }
      onOpenChange(false)
      toast.success("注文を追加しました")
      await onSaved()
    } catch (error) {
      setUncertain(!!pending.current)
      setError(
        error instanceof Error && error.name === "Error"
          ? error.message
          : "保存結果を確認できませんでした。同じ内容で再送できます。",
      )
    } finally {
      busy.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!busy.current) onOpenChange(next)
      }}
    >
      <DialogContent
        className="flex max-h-[calc(100dvh-1rem)] max-w-md flex-col gap-0 overflow-hidden p-0"
        onCloseAutoFocus={event => {
          if (returnFocusRef?.current) {
            event.preventDefault()
            returnFocusRef.current.focus()
          }
        }}
      >
        <DialogHeader className="px-5 pt-5 pb-3 text-left">
          <DialogTitle>注文を追加</DialogTitle>
          <DialogDescription className="sr-only">
            誰の注文かを選び、単価と数量を入力します。
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
            <fieldset className="space-y-4" disabled={isSubmitting || uncertain}>
              <div role="group" aria-label="注文する人">
                {(members.length > 1 || share) && (
                  <div className="text-tabs mb-3">
                    <button
                      type="button"
                      aria-pressed={!share}
                      onClick={() => {
                        setShare(false)
                        setSelected([chosen[0] ?? currentMemberId])
                        setError("")
                      }}
                    >
                      1人分
                    </button>
                    <button
                      type="button"
                      aria-pressed={share}
                      onClick={() => {
                        setShare(true)
                        setError("")
                      }}
                    >
                      シェア
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {members.map(m => {
                    const checked = chosen.includes(m.id)
                    return (
                      <button
                        type="button"
                        key={m.id}
                        aria-pressed={checked}
                        onClick={() => choose(m.id)}
                        className={`inline-flex max-w-full min-h-11 items-center gap-1 rounded-lg border px-3 py-1.5 text-[15px] font-medium ${
                          checked
                            ? "border-primary bg-primary/5 text-primary"
                            : "border-[var(--wm-line-strong)]"
                        }`}
                      >
                        {checked && <Check size={15} className="shrink-0" aria-hidden />}
                        <span>
                          {m.display_name}
                          {m.id === currentMemberId && "（自分）"}
                        </span>
                      </button>
                    )
                  })}
                </div>
                {share && (
                  <button
                    type="button"
                    className="action-link"
                    onClick={() => {
                      setSelected(memberIds)
                      setError("")
                    }}
                  >
                    全員でシェア
                  </button>
                )}
                {removed && (
                  <p role="alert" className="form-error">
                    参加者が変わりました。注文する人を選び直してください。
                  </p>
                )}
              </div>
              <div>
                <label className="block mb-1.5 font-semibold" htmlFor={`${fieldId}-name`}>
                  品名 <span className="note font-normal">任意</span>
                </label>
                <input
                  id={`${fieldId}-name`}
                  className="straight-input"
                  placeholder="例　だし巻き卵"
                  maxLength={200}
                  value={itemName}
                  onChange={e => setItemName(e.target.value)}
                />
                {!itemName && !unitPrice && !!suggestions.size && (
                  <div
                    aria-label="直近の注文から選ぶ"
                    role="group"
                    className="flex flex-wrap gap-x-3"
                  >
                    {[...suggestions].map(([name, unit]) => (
                      <button
                        className="action-link max-w-full"
                        type="button"
                        key={name}
                        onClick={() => {
                          setItemName(name)
                          setUnitPrice(String(unit))
                          setError("")
                        }}
                      >
                        <span className="truncate">{name}</span>
                        <span className="text-sm shrink-0">{formatYen(unit)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-3">
                <div>
                  <label htmlFor={`${fieldId}-price`} className="block mb-1.5 font-semibold">
                    単価（{taxMode === "excluded" ? "税抜" : "税込"}）
                  </label>
                  <NumberField
                    id={`${fieldId}-price`}
                    autoComplete="off"
                    placeholder="500"
                    required
                    value={unitPrice}
                    onChange={next => {
                      setUnitPrice(next)
                      setError("")
                    }}
                  />
                </div>
                <div>
                  <label htmlFor={`${fieldId}-qty`} className="block mb-1.5 font-semibold">
                    数量
                  </label>
                  <NumberField
                    id={`${fieldId}-qty`}
                    unit=""
                    autoComplete="off"
                    required
                    value={quantity}
                    onChange={next => {
                      setQuantity(next)
                      setError("")
                    }}
                  />
                </div>
              </div>
              {shares.length > 0 && (
                <p className="note" aria-live="polite">
                  {chosen
                    .map(
                      (id, i) =>
                        `${members.find(m => m.id === id)?.display_name} ${formatYen(shares[i])}`,
                    )
                    .join("、")}
                </p>
              )}
            </fieldset>
          </div>
          <div className="border-t px-5 py-3">
            {(error || amountError) && (
              <p role="alert" className="form-error">
                {error || amountError}
              </p>
            )}
            {uncertain && (
              <>
                {!error && (
                  <p role="status" className="note">
                    前の送信結果を確認できませんでした。同じ内容で再送できます。
                  </p>
                )}
                <ConfirmAction
                  title="この下書きを消しますか？"
                  detail="保存済みの注文は消えません。一覧を確認してから新しい注文を入力してください。"
                  action="下書きを消す"
                  onConfirm={() => {
                    pending.current = undefined
                    setItemName("")
                    setUnitPrice("")
                    setQuantity("1")
                    setShare(false)
                    setSelected([currentMemberId])
                    setUncertain(false)
                    setError("")
                    onOpenChange(false)
                  }}
                >
                  <button className="action-link" type="button" disabled={isSubmitting}>
                    下書きを消して一覧を確認
                  </button>
                </ConfirmAction>
              </>
            )}
            <button
              type="submit"
              className="main-action w-full"
              disabled={isSubmitting || !restored || !!amountError}
            >
              {isSubmitting ? (
                "追加中…"
              ) : uncertain ? (
                "同じ内容で再送"
              ) : (
                <>
                  <Plus size={18} aria-hidden />
                  {total == null ? "注文を追加" : `${formatYen(total)}の注文を追加`}
                </>
              )}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
