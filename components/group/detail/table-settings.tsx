"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ConfirmAction } from "@/components/layout/controls"
import { menuHeaders } from "@/lib/menu/client"
import type { Table, TableMember } from "@/lib/types/group"
import { canManageMember } from "@/lib/auth/table-policy"
import { BillBreakdown } from "../bill-breakdown"
import { BillingEditor } from "../billing-editor"
import type { Bill, BillingSettings } from "@/lib/utils/billing"

type Props = {
  table: Table
  bill: Bill
  billing: BillingSettings
  currentUserId: string
  members: TableMember[]
  refresh: () => void
}

export function TableSettings({ table, members, currentUserId, refresh, bill, billing }: Props) {
  const router = useRouter()
  const owner = table.owner_user_id === currentUserId
  const canEdit = owner && !table.is_archived
  const locked = !!(table.is_locked || table.auto_lock_at && new Date(table.auto_lock_at) <= new Date())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [edit, setEdit] = useState<{ name: string; date: string; version: string } | null>(null)
  const [target, setTarget] = useState("")
  const candidates = members.filter(member => !member.is_master && member.user_id && member.user_id !== currentUserId)
  const handover = candidates.find(member => member.id === target)

  async function send(method: string, path: string, message: string, payload?: object) {
    if (busy) return false
    setBusy(true)
    setError("")
    try {
      const result = await fetch(path, {
        method, headers: menuHeaders(), body: payload ? JSON.stringify(payload) : undefined, signal: AbortSignal.timeout(15000),
      })
      if (!result.ok) {
        const data = await result.json().catch(() => null)
        setError(data?.error || "変更できませんでした。最新の状態を確認してください。")
        return false
      }
      toast.success(message)
      refresh()
      return true
    } catch {
      setError("変更を確認できませんでした。通信が戻ったら、最新の状態を確認してください。")
      return false
    } finally { setBusy(false) }
  }

  const url = `/api/tables/${table.id}`
  async function saveName(e: FormEvent) {
    e.preventDefault()
    if (!edit || !edit.name.trim() || edit.version !== table.updated_at) return
    if (await send("PATCH", url, "テーブル情報を変更しました", { name: edit.name.trim(), eventDate: edit.date, expectedUpdatedAt: edit.version })) {
      setEdit(null)
    }
  }
  async function remove(member: TableMember) {
    const me = member.user_id === currentUserId
    if (await send("DELETE", `/api/table-members?memberId=${member.id}`,
      me ? "テーブルを退出しました" : `${member.display_name}さんを外しました`)) {
      if (me) router.replace("/group")
    }
  }

  return <div className="space-y-5">
    {canEdit && <section className="space-y-3">
      {!edit ? <div className="flex justify-between items-center gap-3">
        <div><h3 className="font-bold">{table.name}</h3><p className="note">{table.event_date}</p></div>
        <button type="button" className="action-link shrink-0" onClick={() => setEdit({
          name: table.name, date: table.event_date, version: table.updated_at,
        })}>名前と日付を変更</button>
      </div> : <form onSubmit={saveName} className="space-y-2">
        <label className="block">テーブル名<input className="straight-input mt-1" required maxLength={100}
          value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></label>
        <label className="block">開催日<input className="straight-input mt-1" type="date" required
          value={edit.date} onChange={e => setEdit({ ...edit, date: e.target.value })} /></label>
        {edit.version !== table.updated_at && <p role="alert" className="form-error">設定が変更されました。キャンセルして最新の内容を確認してください。</p>}
        <div className="flex justify-end gap-4">
          <button type="button" className="plain-action" onClick={() => setEdit(null)}>キャンセル</button>
          <button type="submit" className="main-action" disabled={busy || !edit.name.trim() || edit.version !== table.updated_at}>保存</button>
        </div>
      </form>}
      <div className="flex items-center justify-between gap-4 fine-rule pt-3">
        <span className="font-semibold">{locked ? "参加締め切り中" : "参加受付中"}</span>
        <button className="outline-action" type="button" disabled={busy}
          onClick={() => void send("PATCH", url, locked ? "参加を再開しました" : "新規参加を締め切りました", { isLocked: !locked })}>
          {locked ? "再開" : "締め切る"}
        </button>
      </div>
    </section>}
    <section aria-label="税とお通し" className="space-y-3 fine-rule pt-4">
      <h3 className="font-bold">税とお通し</h3>
      <BillBreakdown bill={bill} />
      {canEdit && <BillingEditor tableId={table.id} value={billing} version={table.billing_version ?? 0}
        orderSubtotal={bill.orderSubtotal} onSaved={refresh} />}
    </section>
    <section className="fine-rule pt-4">
      <h3 className="font-bold">参加者（{members.length}人）</h3>
      <ul>{members.map(member => {
        const me = member.user_id === currentUserId
        const manage = !table.is_archived && !member.is_master &&
          canManageMember(currentUserId, table.owner_user_id, { userId: member.user_id, addedByUserId: member.added_by_user_id })
        return <li key={member.id} className="flex items-center min-h-12 justify-between gap-3">
          <span>{member.display_name}{me && "（あなた）"}
            <span className="note ml-1">{member.is_master ? "幹事" : !member.user_id ? "名前のみ" : member.is_guest ? "ゲスト" : ""}</span>
          </span>
          {manage && <ConfirmAction title={me ? "テーブルを退出しますか？" : `${member.display_name}さんを外しますか？`}
            detail="注文や支払い履歴が残る人は外せません。参加者が変わると、会計を再計算する必要があります。"
            action={me ? "退出する" : "外す"} onConfirm={() => void remove(member)}>
            <button type="button" disabled={busy} className="plain-action shrink-0 min-w-11" aria-label={me ? "退出する" : member.display_name + "を外す"}>
              {me ? "退出" : "外す"}
            </button>
          </ConfirmAction>}
        </li>
      })}</ul>
    </section>
    {canEdit && !!candidates.length && <section className="fine-rule pt-4">
      <label className="block font-bold mb-2" htmlFor="next-owner">幹事の交代</label>
      <select id="next-owner" value={target} className="straight-input" onChange={e => setTarget(e.target.value)} disabled={busy}>
        <option value="">新しい幹事を選ぶ</option>
        {candidates.map(member => <option key={member.id} value={member.id}>{member.display_name}{member.is_guest && "（ゲスト）"}</option>)}
      </select>
      {handover && <ConfirmAction title={`${handover.display_name}さんに幹事を任せますか？`}
        detail="会計の確定、共有リンクの管理、テーブルの削除などの権限が移ります。あなたは参加者になり、自分では元に戻せません。"
        action="幹事を交代" onConfirm={() => void send("POST", url + "/owner", "幹事を交代しました", { newOwnerMemberId: handover.id })}>
        <button className="action-link mt-1" type="button" disabled={busy}>幹事の交代を確認</button>
      </ConfirmAction>}
    </section>}
    {error && <p role="alert" className="form-error sticky bottom-0 py-3 bg-background">{error}</p>}
  </div>
}
