"use client"

import { useEffect, useState } from "react"

// LINE の中で開いた画面（LIFF）の初期化。LINE のアカウントでサイトにログインしてから、
// redirect: 行き先（?to=）へ移る。invite: 会計の招待を、友だちやグループを選んで送る。

type Mode = "redirect" | "invite"

function safePath(value: string | null) {
  return !!value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") && value.length <= 300
}

export function LiffGate({ liffId, mode }: { liffId: string; mode: Mode }) {
  const [status, setStatus] = useState("LINE のアカウントで開いています…")
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    const fail = (message: string) => { if (!cancelled) { setStatus(message); setFailed(true) } }
    ;(async () => {
      const { default: liff } = await import("@line/liff")
      await liff.init({ liffId })
      const params = new URLSearchParams(window.location.search)
      // LINE から最初に開いたときは、liff.init が本来の行き先へ移し直す。
      if (params.has("liff.state")) return
      if (!liff.isLoggedIn()) { liff.login({ redirectUri: window.location.href }); return }
      const idToken = liff.getIDToken()
      if (!idToken) return fail("LINE のアカウントを確かめられませんでした。LINE のトークからもう一度開いてください。")
      const { signIn } = await import("next-auth/react")
      const result = await signIn("line-liff", { idToken, redirect: false })
      if (!result || result.error) return fail("ログインできませんでした。LINE のトークで、先に「はじめて使う」か「サイトのアカウントとつなぐ」を押してください。")

      if (mode === "invite") {
        const tableId = params.get("t") || ""
        const res = await fetch(`/api/tables/${encodeURIComponent(tableId)}`, { credentials: "same-origin" })
        const table = await res.json().catch(() => ({})) as { name?: string; invite_token?: string; has_invite_password?: boolean; is_locked?: boolean }
        if (!res.ok || !table.invite_token) return fail("この会計の招待を送れません。参加しているか確かめてください。")
        if (table.is_locked) return fail("この会計は参加を締め切っています。")
        if (!liff.isApiAvailable("shareTargetPicker")) return fail("この LINE では友だちを選んで送れません。トークの招待リンクを送ってください。")
        const note = table.has_invite_password ? "\n参加にはパスワードが必要です。" : ""
        const sent = await liff.shareTargetPicker([{ type: "text", text: `「${table.name ?? "会計"}」に参加してください。warimeshi で注文と割り勘を記録しています。${note}\n${window.location.origin}/group/join/${table.invite_token}` }])
        if (cancelled) return
        setStatus(sent ? "招待を送りました。" : "送るのをやめました。")
        if (sent && liff.isInClient()) liff.closeWindow()
        return
      }

      const to = params.get("to")
      let path = "/group"
      if (to?.startsWith("@")) {
        const res = await fetch(`/api/line/liff-target?to=${encodeURIComponent(to)}`, { credentials: "same-origin" })
        const data = await res.json().catch(() => ({})) as { path?: string }
        if (safePath(data.path ?? null)) path = data.path!
      } else if (safePath(to)) {
        path = to!
      }
      window.location.replace(path)
    })().catch(() => fail("開けませんでした。LINE のトークからもう一度開いてください。"))
    return () => { cancelled = true }
  }, [liffId, mode])

  return (
    <main className="min-h-screen flex items-center justify-center px-6">
      <p role={failed ? "alert" : "status"} className={failed ? "max-w-sm text-sm text-destructive" : "text-sm text-muted-foreground"}>{status}</p>
    </main>
  )
}
