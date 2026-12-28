"use client"

import { useEffect, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { CopyAction, ConfirmAction } from "@/components/layout/controls"
import { InviteQRCode } from "../invite-qr-code"
import { InviteShareButton } from "../invite-share-button"
import { useInviteStatus, type InvitationTable } from "./use-invite-status"
import { useSendOnce } from "@/lib/hooks/use-send-once"
import { menuHeaders } from "@/lib/menu/client"
import { forgetSent, keepUnfinished, readUnfinished, type SendTarget } from "@/lib/utils/send-once"
import { UnknownResult } from "../unknown-result"

type Props = { table: InvitationTable; userId: string; onAdded: () => void }

const MEMBERS: SendTarget = {
  url: "/api/table-members",
  refused: "参加者を追加できませんでした。",
  unknown: "参加者を追加できたか確認できませんでした。同じ内容で再送できます。",
}

export function InviteMembers({ table, userId, onAdded }: Props) {
  const router = useRouter()
  const owner = table.owner_user_id === userId
  const addKey = `wm-member-add:${table.id}:${userId}`
  const [unfinished] = useState(() => readUnfinished<string>(addKey))
  const [renewing, setRenewing] = useState(false)
  const [failure, setFailure] = useState("")
  const [byName, setByName] = useState(!!unfinished)
  const [name, setName] = useState(unfinished?.input ?? "")
  const url = `${window.location.origin}/group/join/${table.invite_token}`
  const { locked, expired } = useInviteStatus(table)
  const { send, sent, busy: saving, uncertain } = useSendOnce(MEMBERS, addKey, unfinished?.sent)
  const busy = saving || renewing
  useEffect(() => keepUnfinished(addKey, sent, name), [addKey, sent, name])

  async function addByName(event: FormEvent) {
    event.preventDefault()
    if (busy || !name.trim()) return
    setFailure("")
    const displayName = name.trim()
    const result = await send(() => ({ tableId: table.id, displayName, isGuest: true }))
    if (!result) return
    if (!result.saved) {
      setFailure(result.error)
      return
    }
    toast.success(displayName + "さんを追加しました")
    onAdded()
  }

  async function renew() {
    setRenewing(true)
    try {
      const response = await fetch(`/api/tables/${table.id}`, {
        method: "PATCH",
        headers: menuHeaders(),
        body: JSON.stringify({ regenerateInviteToken: true, expectedUpdatedAt: table.updated_at }),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok || !result.inviteToken) {
        setFailure(result.error || "招待リンクを更新できませんでした。")
        return
      }
      router.replace(
        `/group/table/${encodeURIComponent(result.inviteToken)}${window.location.hash}`,
      )
    } catch {
      setFailure("リンクを更新できたか確認できません。テーブル一覧から開き直してください。")
    } finally {
      setRenewing(false)
    }
  }

  const canAdd = owner || (!locked && !expired)
  const adding = byName && canAdd
  return (
    <>
      {canAdd && (
        <div className="text-tabs" role="group" aria-label="参加方法">
          <button
            type="button"
            className="flex-1"
            aria-pressed={!adding}
            disabled={busy}
            onClick={() => {
              setFailure("")
              setByName(false)
            }}
          >
            招待する
          </button>
          <button
            type="button"
            className="flex-1"
            aria-pressed={adding}
            disabled={busy}
            onClick={() => {
              setFailure("")
              setByName(true)
            }}
          >
            名前で追加
          </button>
        </div>
      )}
      {adding ? (
        <form onSubmit={addByName} className="grid gap-3">
          <label htmlFor="guest-name" className="font-semibold">
            参加者の名前
          </label>
          <input
            autoFocus
            id="guest-name"
            placeholder="例　ひなた"
            maxLength={50}
            required
            className="straight-input"
            value={name}
            disabled={busy || uncertain}
            onChange={e => setName(e.target.value)}
          />
          <p className="line-note">
            この人の注文は、同じテーブルの人が代わりに記録します。本人が入力する場合は「招待する」を選んでください。
          </p>
          {failure && (
            <p className="form-error" role="alert">
              {failure}
            </p>
          )}
          {uncertain && (
            <UnknownResult
              explained={!!failure}
              label="入力を消して参加者を確認"
              title="入力した名前を消しますか？"
              detail="追加済みの参加者は消えません。参加者の一覧にいないときは、もう一度追加してください。"
              action="入力を消す"
              disabled={busy}
              onDiscard={() => {
                if (sent) forgetSent(addKey, sent)
                onAdded()
              }}
            />
          )}
          <button type="submit" className="main-action" disabled={busy || !name.trim()}>
            {busy ? "追加中…" : uncertain ? "同じ内容で再送" : "追加する"}
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          {locked ? (
            <p>
              {owner
                ? "参加を締め切っています。設定の「参加と招待」から再開できます。"
                : "参加を締め切っています。幹事に参加受付の再開をお願いしてください。"}
            </p>
          ) : expired ? (
            <p>
              招待の期限が切れました。{!owner && "幹事に新しいリンクを発行してもらってください。"}
            </p>
          ) : (
            <>
              <div className="text-center">
                <p className="font-semibold mb-2">QRコードを読み取って参加</p>
                <InviteQRCode inviteUrl={url} tableName={table.name} />
                <p className="line-note mt-2">参加すると、自分のスマホで注文を記録できます。</p>
              </div>
              <div className="grid grid-cols-[1fr_auto] items-start gap-2">
                <CopyAction text={url} className="main-action w-full" label="招待リンクをコピー" />
                <InviteShareButton inviteUrl={url} tableName={table.name} />
              </div>
              {table.has_invite_password && (
                <div className="fine-rule pt-3">
                  <p className="font-semibold">招待パスワード</p>
                  {owner && table.invite_password ? (
                    <>
                      <div className="flex items-center justify-between">
                        <code className="text-xl font-bold tracking-wider select-all">
                          {table.invite_password}
                        </code>
                        <CopyAction
                          text={table.invite_password}
                          className="action-link"
                          label="コピー"
                        />
                      </div>
                      <p className="note">参加する人にパスワードも伝えてください。</p>
                    </>
                  ) : (
                    <p className="line-note">
                      {owner
                        ? "パスワードを確認できないときは、設定の「参加と招待」から再発行できます。"
                        : "参加には幹事から届くパスワードが必要です。"}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
          {owner && !locked && (
            <div className="text-center">
              <ConfirmAction
                title="招待リンクを更新しますか？"
                action="リンクを更新"
                detail="今の招待リンクとQRコードは使えなくなります。参加済みの人はテーブル一覧から開けます。"
                onConfirm={() => void renew()}
              >
                <button disabled={busy} type="button" className="plain-action text-sm">
                  {busy ? "更新中…" : "招待リンクを更新"}
                </button>
              </ConfirmAction>
              {failure && (
                <p className="form-error" role="alert">
                  {failure}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}
