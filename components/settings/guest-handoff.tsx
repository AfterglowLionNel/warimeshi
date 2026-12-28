"use client"

import Link from "next/link"
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { ConfirmAction } from "@/components/layout/controls"
import { clearGuestSession, getGuestToken, getGuestUserId } from "@/lib/guest/guest-session"

export type GuestSummary = { id: string; name: string; count: number }

export function GuestHandoff({ source, account }: { source: GuestSummary; account: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)
  async function linkGuest() {
    if (busy) return
    const guestToken = getGuestToken()
    if (!guestToken || getGuestUserId() !== source.id) {
      setError("ゲストとして参加したときのブラウザーで開き直してください。")
      return
    }
    setBusy(true)
    setError("")
    try {
      const res = await fetch("/api/auth/link-guest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestToken }),
        signal: AbortSignal.timeout(15000),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        setError(
          res.status === 409 || res.status === 429
            ? data.error
            : "引き継ぎを確認できません。ゲストとして使った端末とログイン先を確認してください。",
        )
        return
      }
      clearGuestSession()
      setDone(true)
      toast.success(
        data.recalculationRequired?.length
          ? "記録を引き継ぎました。両方で参加していたテーブルは、もう一度精算してください。"
          : "ゲストの記録を引き継ぎました",
      )
      router.refresh()
    } catch {
      setError("通信が戻ったら、テーブル一覧で引き継ぎの結果を確認してください。")
    } finally {
      setBusy(false)
    }
  }
  return (
    <section id="guest" className="fine-rule py-5">
      <h2 className="title-2 mb-2">ゲストの記録を引き継ぐ</h2>
      {done ? (
        <p role="status">
          テーブルを引き継ぎました。
          <Link href="/group" className="action-link">
            一覧を見る
          </Link>
        </p>
      ) : (
        <>
          <p>
            この端末で「{source.name}」として参加した{source.count}
            件のテーブルを、ログイン中のアカウントに引き継げます。
          </p>
          <p className="line-note">
            ゲストとログイン中のアカウントの両方で参加しているテーブルは、注文が1人分にまとまるので、もう一度精算してください。そのテーブルに支払い済みの記録があるときや、アーカイブ済みのときは引き継げません。
          </p>
          <ConfirmAction
            title="すべての記録を引き継ぎますか？"
            action="引き継ぐ"
            onConfirm={() => void linkGuest()}
            detail={
              <>
                ゲスト「{source.name}」のテーブル、注文、幹事の権限を「{account}
                」に移します。引き継ぐとゲストには戻せません。
              </>
            }
          >
            <button type="button" className="outline-action mt-3" disabled={busy}>
              {busy ? "引き継ぎ中…" : "引き継ぎ先を確認"}
            </button>
          </ConfirmAction>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  )
}
