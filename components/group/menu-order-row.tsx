"use client"

import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatCurrency } from "@/lib/utils/format"
import { finishOperation, menuHeaders, operationId } from "@/lib/menu/client"
import type { MenuItem } from "@/lib/menu/types"
import type { TableMember } from "@/lib/types/group"
import { orderTotal } from "@/lib/utils/money"

export function MenuOrderRow({ item, tableId, userId, members, billingVersion, taxMode, onSaved, onEdit }: {
  item: MenuItem; tableId: string; userId: string; members: TableMember[]; billingVersion: number; taxMode: string;
  onSaved: () => void; onEdit: (item: MenuItem) => void
}) {
  const [shared, setShared] = useState(false)
  const [individual, setIndividual] = useState([{ memberId: "", quantity: "1" }])
  const [sharingMembers, setSharingMembers] = useState<string[]>([])
  const [sharedQuantity, setSharedQuantity] = useState("1")
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [conflict, setConflict] = useState(false)
  const key = `wm-menu-order:${tableId}:${userId}:${item.id}`
  const quantity = shared ? Number(sharedQuantity) : individual.reduce((sum, row) => sum + Number(row.quantity), 0)
  const total = item.unitPrice * quantity

  async function add() {
    if (running.current) return
    setError(""); setMessage(""); setConflict(false)
    try {
      orderTotal(item.unitPrice, quantity)
      const ids = new Set(members.map(member => member.id))
      if (shared ? sharingMembers.length < 2 || sharingMembers.some(id => !ids.has(id)) : individual.some(row => !ids.has(row.memberId) || !Number.isInteger(Number(row.quantity)) || Number(row.quantity) < 1) || new Set(individual.map(row => row.memberId)).size !== individual.length) throw new Error(shared ? "シェアする人を2人以上選んでください。" : "注文した人と個数を選んでください。同じ人は1行にまとめてください。")
      const common = { table_id: tableId, menu_item_id: item.id, menu_version: item.version, billing_version: billingVersion, item_name: item.name, unit_price: item.unitPrice }
      const orders = shared ? [{ ...common, member_id: sharingMembers[0], member_ids: sharingMembers, quantity: Number(sharedQuantity) }] : individual.map(row => ({ ...common, member_id: row.memberId, quantity: Number(row.quantity) }))
      running.current = true; setBusy(true)
      const requestId = await operationId(key, orders)
      const response = await fetch("/api/orders", { method: "POST", headers: menuHeaders(), body: JSON.stringify({ requestId, orders }), signal: AbortSignal.timeout(15000) })
      const result = await response.json()
      if (!response.ok) { setConflict(response.status === 409); throw new Error(result.error || "注文を保存できませんでした。") }
      finishOperation(key)
      setMessage(`${item.name} ${quantity}個を追加しました。`)
      setIndividual(rows => rows.map(row => ({ ...row, quantity: "1" }))); setSharedQuantity("1")
      onSaved()
    } catch (e) { setError(e instanceof Error && e.name === "Error" ? e.message : "保存結果を確認できません。同じ内容で再試行できます。") }
    finally { running.current = false; setBusy(false) }
  }

  return <div className="space-y-3 border-b py-5">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><h3 className="break-words text-base font-semibold">{item.name}</h3><p className="text-sm tabular-nums">単価 {formatCurrency(item.unitPrice)}（{taxMode === "excluded" ? "税抜" : "税込"}）</p></div>
      <Button type="button" variant="ghost" className="min-h-11 shrink-0" onClick={() => onEdit(item)} disabled={busy}>編集</Button>
    </div>
    <fieldset disabled={busy} className="space-y-3">
      <legend className="sr-only">{item.name}の注文</legend>
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={shared} onChange={e => { setShared(e.target.checked); setError(""); setMessage("") }} className="size-5 accent-primary" /><span>この商品を複数人でシェアする</span></label>
      {shared ? <>
        <label className="flex items-center gap-3"><span>商品の総数量</span><Input aria-label={`${item.name}のシェアする数量`} type="number" inputMode="numeric" min={1} max={10000} step={1} value={sharedQuantity} onChange={e => setSharedQuantity(e.target.value)} className="h-11 w-24 text-base" /></label>
        <fieldset><legend className="mb-2 text-sm">シェアする人</legend><div className="flex flex-wrap gap-x-4">{members.map(member => <label key={member.id} className="flex min-h-11 max-w-full items-center gap-2"><input type="checkbox" checked={sharingMembers.includes(member.id)} onChange={e => setSharingMembers(ids => e.target.checked ? [...ids, member.id] : ids.filter(id => id !== member.id))} className="size-5 shrink-0 accent-primary" /><span className="break-all">{member.display_name}</span></label>)}</div></fieldset>
        <p className="text-sm text-muted-foreground">商品の合計を選んだ人で均等に分け、端数は1円ずつ配分します。</p>
      </> : <>
        {individual.map((row, index) => <div key={index} className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-32 space-y-1"><span className="text-sm">注文した人</span><select aria-label={`${item.name}の注文者${index + 1}`} value={row.memberId} onChange={e => setIndividual(rows => rows.map((value, i) => i === index ? { ...value, memberId: e.target.value } : value))} className="h-11 w-full rounded-md border bg-background px-2 text-base"><option value="">名前を選択</option>{members.map(member => <option key={member.id} value={member.id}>{member.display_name}</option>)}</select></label>
          <label className="w-20 space-y-1"><span className="text-sm">数量</span><Input aria-label={`${item.name}の数量${index + 1}`} type="number" inputMode="numeric" min={1} max={10000} step={1} value={row.quantity} onChange={e => setIndividual(rows => rows.map((value, i) => i === index ? { ...value, quantity: e.target.value } : value))} className="h-11 text-base" /></label>
          {individual.length > 1 && <Button type="button" variant="ghost" className="min-h-11" aria-label={`注文者${index + 1}の入力を外す`} onClick={() => setIndividual(rows => rows.filter((_, i) => i !== index))}>外す</Button>}
        </div>)}
        {individual.length < Math.min(50, members.length) && <Button type="button" variant="outline" className="min-h-11" onClick={() => setIndividual(rows => [...rows, { memberId: "", quantity: "1" }])}>注文した人を追加</Button>}
      </>}
      <div className="flex items-center justify-between gap-3"><p className="font-semibold tabular-nums">合計 {Number.isSafeInteger(total) && total >= 0 ? formatCurrency(total) : "—"}</p><Button type="button" className="min-h-11" onClick={add} disabled={busy}>{busy ? "追加中…" : "注文に追加"}</Button></div>
    </fieldset>
    {error && <div role="alert" className="space-y-2 text-sm text-destructive"><p>{error}</p>{conflict && <Button type="button" variant="outline" className="min-h-11" onClick={() => { finishOperation(key); onSaved(); setConflict(false); setError("最新の単価と注文一覧を確認してから、追加してください。") }}>最新の内容を確認</Button>}</div>}
    <p role="status" className="text-sm">{message}</p>
  </div>
}
