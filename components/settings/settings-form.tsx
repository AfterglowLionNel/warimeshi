"use client"

import { useEffect, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import type { User } from "@/lib/types/group"
import { GuestHandoff, type GuestSummary } from "./guest-handoff"
import { ConnectedApps } from "./connected-apps"
import { SiteHeader } from "@/components/layout/site-header"
import { Switch } from "@/components/ui/switch"
import { LogoutButton } from "@/components/auth/logout-control"
import { toast } from "sonner"

function OfflinePreference() {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    try {
      if ("serviceWorker" in navigator) setEnabled(localStorage.getItem("sw-disabled") !== "1")
    } catch { setError("このブラウザーでは設定を保存できません。") }
  }, [])

  async function change(next: boolean) {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      if (next) localStorage.removeItem("sw-disabled")
      else localStorage.setItem("sw-disabled", "1")
      if (process.env.NODE_ENV === "production") {
        if (next) await navigator.serviceWorker.register("/sw.js")
        else {
          const current = await navigator.serviceWorker.getRegistration("/")
          if (current) await current.unregister()
          if ("caches" in window) {
            const names = await caches.keys()
            await Promise.all(names.filter(n => n.startsWith("warimeshi-")).map(n => caches.delete(n)))
          }
        }
      }
      setEnabled(next)
      toast.success("この端末の設定を変更しました")
    } catch {
      try {
        if (enabled) localStorage.removeItem("sw-disabled")
        else localStorage.setItem("sw-disabled", "1")
      } catch { /* Storage may be unavailable. */ }
      setError("変更を確認できませんでした。ブラウザーの保存設定を確認し、もう一度お試しください。")
    } finally { setBusy(false) }
  }

  return <section className="fine-rule py-5">
    <label className="min-h-11 flex gap-4 justify-between items-center font-semibold">
      オフライン表示
      <Switch disabled={enabled === null || busy} checked={enabled ?? false} onCheckedChange={change} />
    </label>
    <p className="note">{enabled === null ? "このブラウザーではオフライン表示を設定できません。" :
      "次回の読み込みから、通信が切れたときに案内ページを表示します。テーブルの同期には通信が必要です。"}</p>
    {error && <p role="alert" className="form-error">{error}</p>}
  </section>
}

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
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname }), signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) {
        setError(res.status === 401 || res.status === 403 ? "ログインし直してください。" : "名前を保存できませんでした。もう一度お試しください。")
        return
      }
      setSaved(nickname.trim())
      setNickname(nickname.trim())
      toast.success("ニックネームを保存しました")
      router.refresh()
    } catch { setError("保存結果を確認できませんでした。通信が戻ったらもう一度お試しください。") }
    finally { setSaving(false) }
  }

  return <>
    <SiteHeader active="/menu"><Link href="/group">テーブル一覧</Link></SiteHeader>
    <main className="work-width account-settings">
      <h1 className="page-title">設定</h1>
      {user.email && <p className="note">{user.email}</p>}
      <div className="account-tools">
        <div className="profile-tools">
          <form onSubmit={save} className="py-5">
            <label className="font-semibold" htmlFor="nickname">ニックネーム</label>
            <div className="my-2 flex gap-2">
              <input id="nickname" className="straight-input" autoComplete="nickname" maxLength={50} placeholder="表示名"
                value={nickname} onChange={e => setNickname(e.target.value)} disabled={saving} />
              <button type="submit" className="main-action shrink-0" disabled={saving || nickname.trim() === saved}>
                {saving ? "保存中…" : "保存"}
              </button>
            </div>
            <p className="note">次にテーブルに参加するときの名前です。</p>
            {error && <p className="form-error" role="alert">{error}</p>}
          </form>
          {guest && <GuestHandoff source={guest} account={user.email || user.nickname || "ログイン中のアカウント"} />}
        </div>
        <ConnectedApps />
        <div className="device-tools">
          <OfflinePreference />
          <LogoutButton variant="outline" className="min-h-12 w-full" />
        </div>
      </div>
    </main>
  </>
}
