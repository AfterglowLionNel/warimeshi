"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import type { User } from "@/lib/types/group"
import { GuestHandoff, type GuestSummary } from "./guest-handoff"
import { ConnectedApps } from "./connected-apps"
import { SiteHeader } from "@/components/layout/site-header"
import { LogoutButton } from "@/components/auth/logout-control"
import { toast } from "sonner"

export function SettingsForm({ user, guest }: { user: User; guest: GuestSummary | null }) {
  const [nickname, setNickname] = useState(user.nickname || "")
  const [saved, setSaved] = useState(user.nickname || "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const router = useRouter()

  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving || nickname.trim() === saved) return
    setError("")
    setSaving(true)
    try {
      const res = await fetch("/api/users/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname }),
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) {
        setError(
          res.status === 401 || res.status === 403
            ? "ログインし直してください。"
            : "名前を保存できませんでした。もう一度お試しください。",
        )
        return
      }
      setSaved(nickname.trim())
      setNickname(nickname.trim())
      toast.success("ニックネームを保存しました")
      router.refresh()
    } catch {
      setError("保存結果を確認できませんでした。通信が戻ったらもう一度お試しください。")
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <SiteHeader active="/settings" />
      <main className="work-width account-settings">
        <Link className="plain-action mb-2" href="/group">
          テーブル一覧に戻る
        </Link>
        <h1 className="page-title">設定</h1>
        {user.email && <p className="note">{user.email}</p>}
        <div className="account-tools">
          <div className="profile-tools">
            <form onSubmit={save} className="py-5">
              <label className="font-semibold" htmlFor="nickname">
                ニックネーム
              </label>
              <div className="my-2 flex gap-2">
                <input
                  id="nickname"
                  className="straight-input"
                  autoComplete="nickname"
                  maxLength={50}
                  placeholder="例 ゆう"
                  value={nickname}
                  onChange={e => setNickname(e.target.value)}
                  disabled={saving}
                />
                <button
                  type="submit"
                  className="main-action shrink-0"
                  disabled={saving || nickname.trim() === saved}
                >
                  {saving ? "保存中…" : "保存"}
                </button>
              </div>
              <p className="note">
                参加者に表示される名前です。変更は、これから参加するテーブルに反映されます。
              </p>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
            </form>
            {guest && (
              <GuestHandoff
                source={guest}
                account={user.email || user.nickname || "ログイン中のアカウント"}
              />
            )}
          </div>
          <ConnectedApps />
          <div className="device-tools">
            <LogoutButton variant="outline" className="min-h-12 w-full" />
          </div>
        </div>
      </main>
    </>
  )
}
