"use client"

import { useState } from "react"
import { toast } from "sonner"
import { menuHeaders } from "@/lib/menu/client"
import { MAX_ORDER_TOTAL, orderTotal } from "@/lib/utils/money"
import type { TableMember } from "@/lib/types/group"
import { ConfirmAction, NumberField } from "@/components/layout/controls"
import type { DisplayOrder } from "@/lib/utils/order-ledger"

function sharedKey(tableId: string, entry: DisplayOrder) {
  return {
    tableId, sharedGroupId: entry.key,
    expected: entry.orders.map(o => ({ id: o.id, updatedAt: o.updated_at })),
  }
}

async function removeOrder(tableId: string, entry: DisplayOrder, refresh: () => Promise<void>) {
  try {
    const res = await fetch(entry.isGrouped ? "/api/orders" : `/api/orders/${entry.key}`, {
      method: "DELETE", headers: entry.isGrouped ? menuHeaders() : { ...menuHeaders(), "X-Order-Updated-At": entry.orders[0].updated_at },
      signal: AbortSignal.timeout(15000),
      ...(entry.isGrouped ? { body: JSON.stringify(sharedKey(tableId, entry)) } : {}),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => null)
      toast.error(data?.error || "削除できませんでした。一覧を確認してください。")
    } else toast.success("注文を削除しました")
  } catch {
    toast.error("削除結果を確認できません。一覧を更新してください。")
  }
  await refresh()
}

function integer(raw: string) {
  return /^\d+$/.test(raw) ? Number(raw) : NaN
}

export function OrderEditor({ entry, tableId, members, onCancel, onSaved }: {
  entry: DisplayOrder
  tableId: string
  members: TableMember[]
  onCancel: () => void
  onSaved: () => Promise<void>
}) {
  const order = entry.orders[0]
  const [member, setMember] = useState(order.member_id)
  const [name, setName] = useState(entry.itemName ?? "")
  const [price, setPrice] = useState(String(entry.source?.unitPrice ?? order.unit_price))
  const [qty, setQty] = useState(String(entry.source?.quantity ?? order.quantity))
  const [amount, setAmount] = useState(String(entry.totalAmount))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const totalOnly = entry.isGrouped && !entry.source
  let total = NaN
  if (totalOnly) total = integer(amount)
  else {
    try { total = orderTotal(integer(price), integer(qty)) } catch { /* invalid drafts have no preview */ }
  }
  const valid = Number.isSafeInteger(total) && total >= 0 && total <= MAX_ORDER_TOTAL

  async function save() {
    if (pending || !valid) return
    setPending(true)
    setError("")
    const body = entry.isGrouped ? {
      ...sharedKey(tableId, entry), itemName: name.trim(), totalAmount: total,
      ...(!totalOnly && { sourceUnitPrice: integer(price), sourceQuantity: integer(qty) }),
    } : {
      updates: { member_id: member, item_name: name.trim() || null, unit_price: integer(price),
        quantity: integer(qty), expected_updated_at: order.updated_at },
    }
    try {
      const res = await fetch(entry.isGrouped ? "/api/orders" : `/api/orders/${entry.key}`, {
        method: "PATCH", headers: menuHeaders(), body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setError(data?.error || "変更できませんでした。内容を確認してください。")
        return
      }
      toast.success("注文を変更しました")
      await onSaved()
    } catch {
      setError("保存結果を確認できません。通信が戻ったら、一覧を確認してください。")
    } finally {
      setPending(false)
    }
  }

  return <form className="order-editor" onSubmit={event => { event.preventDefault(); void save() }}>
    <fieldset disabled={pending} className="grid gap-3 min-w-0">
      <legend className="title-2 mb-2">注文を編集</legend>
      {entry.isGrouped ? <p className="note">{entry.memberNames.join("、")}でシェアした注文全体を変更します。</p> :
        <label>注文した人
          <select className="straight-input" value={member} onChange={e => setMember(e.target.value)}>
            {members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}
          </select>
        </label>}
      <label>品名<input autoFocus className="straight-input" maxLength={200} value={name} onChange={e => setName(e.target.value)} /></label>
      {totalOnly ? <div>
        <label htmlFor="edit-total">シェアした合計</label>
        <NumberField id="edit-total" value={amount} onChange={setAmount} />
      </div> : <div className="grid grid-cols-[1.6fr_1fr] gap-2">
        <div className="min-w-0"><label htmlFor="edit-price">単価</label>
          <NumberField id="edit-price" value={price} onChange={setPrice} />
        </div>
        <div className="min-w-0"><label htmlFor="edit-qty">数量</label>
          <NumberField id="edit-qty" unit="" value={qty} onChange={setQty} />
        </div>
      </div>}
      {valid ? <span className="font-semibold text-right">合計 {total.toLocaleString("ja-JP")}円</span> :
        <span role="alert" className="form-error">{totalOnly ? "合計は0〜100,000,000円の整数です。" : "単価は0〜10,000,000円、数量は1〜10,000個で、合計は100,000,000円以内です。"}</span>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <ConfirmAction title={entry.isGrouped ? "シェアした注文を削除しますか？" : "注文を削除しますか？"}
        detail={`${entry.memberNames.join("、")}の「${entry.itemName || "品名なし"}」${entry.totalAmount.toLocaleString("ja-JP")}円を削除します。`}
        action="削除する" onConfirm={() => {
          setPending(true)
          void removeOrder(tableId, entry, onSaved).finally(() => setPending(false))
        }}>
        <button className="action-link justify-self-start" type="button">この注文を削除</button>
      </ConfirmAction>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="outline-action" onClick={onCancel}>キャンセル</button>
        <button type="submit" className="main-action" disabled={!valid}>{pending ? "保存中…" : "保存する"}</button>
      </div>
    </fieldset>
  </form>
}
