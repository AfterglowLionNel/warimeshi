"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, ArrowRight } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { CheersArt } from "@/components/layout/illustrations"
import {
  getGuestToken,
  getOrCreateGuestSession,
  validateGuestToken,
} from "@/lib/guest/guest-session"
import { formatEventDate } from "@/lib/utils/format-settlement"
import { menuHeaders } from "@/lib/menu/client"

const unavailable = {
  invalid_invite: ["招待リンクが無効です", "幹事に新しい招待リンクを送ってもらってください。"],
  invite_expired: ["招待の期限が切れています", "幹事に新しい招待リンクを送ってもらってください。"],
  locked: ["参加を締め切りました", "参加したいときは、幹事に締め切りの解除をお願いしてください。"],
}
type Invite = {
  id: string
  token: string
  name: string
  date: string
  requiresPassword: boolean
  count: number
  ownerName: string | null
}
type Props =
  | { error: keyof typeof unavailable; invite?: never; profile?: never }
  | { invite: Invite; error?: never; profile?: { nickname: string | null; guest: boolean } }

export function JoinTablePageClient({ invite, error, profile }: Props) {
  const router = useRouter()
  const [displayName, setDisplayName] = useState(profile?.nickname?.slice(0, 50) ?? "")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState("")
  const sending = useRef(false)

  useEffect(() => {
    const token = getGuestToken()
    if (profile || !token) return
    let active = true
    // Older devices may have only the local credential. Reuse it before starting another session.
    void validateGuestToken(token).then(result => {
      if (!active) return
      if (result.valid) router.refresh()
      else if (result.retryable)
        setFailure("ゲスト情報を確認できません。通信が戻ったら再読み込みしてください。")
    })
    return () => {
      active = false
    }
  }, [profile, router])

  async function join(event: FormEvent) {
    event.preventDefault()
    if (!invite || sending.current) return
    const name = displayName.trim()
    if (!name) {
      setFailure("参加者に表示する名前を入力してください。")
      return
    }
    if (invite.requiresPassword && !password.trim()) {
      setFailure("招待パスワードを入力してください。")
      return
    }
    sending.current = true
    setBusy(true)
    setFailure("")
    try {
      if (!profile) await getOrCreateGuestSession(name)
      const result = await fetch("/api/table-members", {
        method: "POST",
        headers: menuHeaders(),
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          tableId: invite.id,
          inviteToken: invite.token,
          displayName: name,
          invitePassword: invite.requiresPassword ? password.trim() : undefined,
        }),
      })
      if (result.ok) {
        router.replace(`/group/table/${encodeURIComponent(invite.token)}#orders`)
        return
      }
      const data = await result.json().catch(() => null)
      setFailure(
        result.status === 401
          ? "ログイン状態が変わりました。再読み込みしてから参加してください。"
          : data?.error || "参加できませんでした。招待リンクを確認してください。",
      )
    } catch {
      setFailure(
        "参加できたか確認できません。通信が戻ったら、もう一度「参加する」を押してください。",
      )
    }
    sending.current = false
    setBusy(false)
  }

  return (
    <>
      <SiteHeader minimal>
        <Link href="/group">
          <ArrowLeft size={16} aria-hidden />
          テーブル一覧
        </Link>
      </SiteHeader>
      <main className="reading-width">
        {invite ? (
          <>
            <div className="page-heading">
              <div>
                <p className="note mb-1">テーブルに参加</p>
                <h1>{invite.name}</h1>
              </div>
              <CheersArt />
            </div>
            <p className="note pb-4">
              {formatEventDate(invite.date)} ・ {invite.count}人が参加中
              {invite.ownerName && ` ・ 幹事 ${invite.ownerName}`}
            </p>
            <form onSubmit={join} className="fine-rule pt-5 space-y-5">
              <div>
                <label className="block font-semibold mb-1.5" htmlFor="displayName">
                  あなたの名前
                </label>
                <input
                  id="displayName"
                  autoComplete="nickname"
                  maxLength={50}
                  className="straight-input"
                  placeholder="例　はるか"
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  disabled={busy}
                  aria-describedby="join-note"
                  required
                />
                <p id="join-note" className="line-note">
                  一緒に注文する人に表示されます。
                </p>
              </div>
              {invite.requiresPassword && (
                <div>
                  <label className="block font-semibold mb-1.5" htmlFor="invitePassword">
                    招待パスワード
                  </label>
                  <input
                    id="invitePassword"
                    type="text"
                    autoComplete="one-time-code"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={64}
                    className="straight-input"
                    placeholder="幹事から届いたパスワード"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    disabled={busy}
                    required
                  />
                </div>
              )}
              {failure && (
                <p className="form-error" role="alert">
                  {failure}
                </p>
              )}
              <button type="submit" className="main-action w-full" disabled={busy}>
                {busy ? "参加しています…" : "参加する"}
                <ArrowRight size={18} aria-hidden />
              </button>
            </form>
            {!profile && (
              <div className="mt-5 text-center">
                <p className="note">ゲストのまま参加できます。</p>
                <Link
                  className="action-link"
                  href={`/auth/login?redirect=${encodeURIComponent("/group/join/" + invite.token)}`}
                >
                  ログインして参加
                </Link>
              </div>
            )}
          </>
        ) : (
          <>
            <h1 className="page-title">{unavailable[error][0]}</h1>
            <p className="mt-3">{unavailable[error][1]}</p>
            <Link className="outline-action mt-6" href="/group">
              テーブル一覧へ
            </Link>
          </>
        )}
      </main>
    </>
  )
}
