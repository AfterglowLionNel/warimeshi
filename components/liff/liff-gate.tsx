"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { SiteHeader } from "@/components/layout/site-header"
import { TicketArt } from "@/components/layout/illustrations"
import { safeSitePath } from "@/lib/line/safe-path"

type Mode = "redirect" | "invite"
type InviteTable = {
  name?: string
  invite_token?: string
  invite_token_expires_at?: string | null
  has_invite_password?: boolean
  is_archived?: boolean
  is_locked?: boolean
  auto_lock_at?: string | null
}

export function LiffGate({ liffId, mode }: { liffId: string; mode: Mode }) {
  const [status, setStatus] = useState("LINEのアカウントを確認しています…")
  const [phase, setPhase] = useState<"loading" | "failed" | "done">("loading")

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    function fail(message: string) {
      if (signal.aborted) return
      setStatus(message)
      setPhase("failed")
      controller.abort()
      clearTimeout(timeout)
    }
    const timeout = setTimeout(
      () => fail("LINEとの接続に時間がかかっています。通信を確認して、もう一度お試しください。"),
      20000,
    )
    async function connect() {
      const { default: liff } = await import("@line/liff")
      if (signal.aborted) return
      await liff.init({ liffId })
      if (signal.aborted) return
      const params = new URLSearchParams(window.location.search)
      // LINE resolves the original destination on its first redirect.
      if (params.has("liff.state")) return
      if (!liff.isLoggedIn()) {
        liff.login({ redirectUri: window.location.href })
        return
      }
      const idToken = liff.getIDToken()
      if (!idToken)
        return fail("LINEのアカウントを確認できませんでした。LINEのトークから開き直してください。")
      const { signIn } = await import("next-auth/react")
      if (signal.aborted) return
      const result = await signIn("line-liff", { idToken, redirect: false })
      if (signal.aborted) return
      if (!result?.ok || result.error)
        return fail(
          "ログインできませんでした。LINEのトークで「はじめて使う」か「テーブルを表示」を押してください。",
        )

      if (mode === "invite") {
        const tableId = params.get("t")
        if (!tableId)
          return fail(
            "招待するテーブルが指定されていません。テーブルを選び、もう一度「招待する」を押してください。",
          )
        const res = await fetch(`/api/tables/${encodeURIComponent(tableId)}`, {
          credentials: "same-origin",
          signal,
        })
        const table = (await res.json().catch(() => ({}))) as InviteTable
        if (signal.aborted) return
        if (res.status >= 500)
          return fail("招待リンクを読み込めませんでした。時間をおいてもう一度お試しください。")
        if (!res.ok || !table.invite_token)
          return fail(
            "招待を送れません。このアカウントでテーブルに参加しているか確認してください。",
          )
        if (table.is_archived) return fail("アーカイブしたテーブルには招待できません。")
        if (
          table.is_locked ||
          (table.auto_lock_at && Date.parse(table.auto_lock_at) <= Date.now())
        ) {
          return fail("このテーブルは参加を締め切っています。")
        }
        if (
          table.invite_token_expires_at &&
          Date.parse(table.invite_token_expires_at) <= Date.now()
        ) {
          return fail("招待リンクの期限が切れています。幹事にリンクの更新を頼んでください。")
        }
        if (!liff.isApiAvailable("shareTargetPicker"))
          return fail(
            "このLINEでは友だちを選べません。テーブルの「招待」からリンクをコピーして送ってください。",
          )
        const note = table.has_invite_password ? "\n参加にはパスワードが必要です。" : ""
        const text = `「${table.name ?? "テーブル"}」に参加してください。warimeshiで注文と割り勘を記録しています。${note}\n${window.location.origin}/group/join/${table.invite_token}`
        // The time the user spends choosing friends is not a network timeout.
        clearTimeout(timeout)
        setStatus("招待を送る相手を選んでください。")
        const sent = await liff.shareTargetPicker([{ type: "text", text }])
        if (signal.aborted) return
        setStatus(sent ? "招待を送りました。" : "招待をキャンセルしました。")
        setPhase("done")
        if (sent && liff.isInClient()) liff.closeWindow()
        return
      }

      const to = params.get("to")
      let path = safeSitePath(to)
      if (to?.startsWith("@")) {
        const res = await fetch(`/api/line/liff-target?to=${encodeURIComponent(to)}`, {
          credentials: "same-origin",
          signal,
        })
        const data = (await res.json().catch(() => ({}))) as { path?: string }
        path = safeSitePath(data.path)
        if (signal.aborted) return
        if (!res.ok || !path)
          return fail("指定したテーブルを開けませんでした。テーブル一覧から選び直してください。")
      }
      window.location.replace(path ?? "/group")
    }
    void connect().catch(() => fail("LINEの画面を開けませんでした。トークから開き直してください。"))
    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [liffId, mode])

  return (
    <>
      <SiteHeader minimal />
      <main className="reading-width">
        <div className="page-heading">
          <h1>{mode === "invite" ? "LINEで招待" : "LINEで開く"}</h1>
          <TicketArt />
        </div>
        <p role={phase === "failed" ? "alert" : "status"}>{status}</p>
        {phase !== "loading" && (
          <div className="mt-6 grid gap-3">
            {phase === "failed" && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="main-action"
              >
                もう一度試す
              </button>
            )}
            <Link href="/group" className="outline-action">
              テーブル一覧を開く
            </Link>
            <Link href="/guide#line" className="action-link">
              LINEで使う手順を見る
            </Link>
          </div>
        )}
      </main>
    </>
  )
}
