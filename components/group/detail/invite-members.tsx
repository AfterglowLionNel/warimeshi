"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { CopyAction, ConfirmAction } from "@/components/layout/controls"
import { InviteQRCode } from "../invite-qr-code"
import { InviteShareButton } from "../invite-share-button"
import type { TableView } from "@/lib/services/table-view"
import { menuHeaders } from "@/lib/menu/client"

type Props = { table: TableView["table"] & { invite_password: string | null }; owner: boolean }

export function InviteMembers({ table, owner }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState("")
  const url = `${window.location.origin}/group/join/${table.invite_token}`
  const locked = table.is_locked || !!(table.auto_lock_at && new Date(table.auto_lock_at) <= new Date())
  const expired = table.invite_token_expires_at && new Date(table.invite_token_expires_at) <= new Date()

  async function renew() {
    setBusy(true)
    try {
      const response = await fetch(`/api/tables/${table.id}`, {
        method: "PATCH", headers: menuHeaders(),
        body: JSON.stringify({ regenerateInviteToken: true, expectedUpdatedAt: table.updated_at }), signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok || !result.inviteToken) {
        setFailure(result.error || "招待リンクを更新できませんでした。")
        return
      }
      router.replace(`/group/table/${encodeURIComponent(result.inviteToken)}${window.location.hash}`)
    } catch {
      setFailure("リンクを更新できたか確認できません。テーブル一覧から開き直してください。")
    } finally { setBusy(false) }
  }

  if (locked) return <p>{owner ? "参加を締め切っています。設定で参加受付を再開してください。" : "参加を締め切っています。幹事に参加受付の再開をお願いしてください。"}</p>
  return <div className="space-y-4">
    {expired ? <p>招待の期限が切れました。{!owner && "幹事に新しいリンクを発行してもらってください。"}</p> : <>
      <div>
        <label className="block font-semibold mb-1" htmlFor="invite-link">招待リンク</label>
        <input id="invite-link" className="straight-input" value={url} readOnly onFocus={e => e.target.select()} />
        <CopyAction text={url} className="main-action w-full mt-2" label="招待リンクをコピー" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <InviteQRCode inviteUrl={url} tableName={table.name} />
        <InviteShareButton inviteUrl={url} tableName={table.name} />
      </div>
      {table.has_invite_password && <div className="fine-rule pt-3">
        <p className="font-semibold">招待パスワード</p>
        {owner && table.invite_password ? <>
          <div className="flex items-center justify-between">
            <code className="text-xl font-bold tracking-wider select-all">{table.invite_password}</code>
            <CopyAction text={table.invite_password} className="action-link" label="コピー" />
          </div>
          <p className="note">参加する人にパスワードも伝えてください。</p>
        </> : <p className="line-note">参加には幹事から届くパスワードが必要です。</p>}
      </div>}
    </>}
    {owner && <div className="fine-rule pt-2">
      <ConfirmAction title="招待リンクを更新しますか？" action="リンクを更新" detail="今の招待リンクとQRコードは使えなくなります。参加済みの人はテーブル一覧から開けます。"
        onConfirm={() => void renew()}>
        <button disabled={busy} type="button" className="action-link">{busy ? "更新中…" : "招待リンクを更新"}</button>
      </ConfirmAction>
      {failure && <p className="form-error" role="alert">{failure}</p>}
    </div>}
  </div>
}
