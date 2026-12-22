"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"

// 承認・拒否を送り、返ってきた URL（AI アプリの戻り先）へ移動する。
// CSP の form-action で外部への送信が止まらないよう、fetch と location.assign を使う。
export function ConsentActions({ requestId }: { requestId: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function decide(approve: boolean) {
    if (busy) return
    setBusy(true); setError("")
    try {
      const response = await fetch("/api/oauth/authorize/decision", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
        body: JSON.stringify({ requestId, approve }), signal: AbortSignal.timeout(15000),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || typeof data.redirect !== "string") throw new Error(typeof data.error === "string" ? data.error : "処理できませんでした。")
      window.location.assign(data.redirect)
    } catch (e) {
      setError(e instanceof Error && e.name === "Error" ? e.message : "通信を確認して、もう一度お試しください。")
      setBusy(false)
    }
  }
  return (
    <div className="space-y-3 fine-rule pt-4">
      {busy && <p role="status">処理中…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button className="min-h-12 flex-1 text-base" disabled={busy} onClick={() => decide(true)}>許可する</Button>
        <Button className="min-h-12 flex-1 text-base" variant="outline" disabled={busy} onClick={() => decide(false)}>許可しない</Button>
      </div>
    </div>
  )
}
