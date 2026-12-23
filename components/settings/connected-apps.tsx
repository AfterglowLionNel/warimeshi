"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { scopeTitle } from "@/lib/oauth/scope-labels"
import { ClaudeConnect } from "@/components/guide/ai-connect"
import { ConfirmAction } from "@/components/layout/controls"

type Grant = { id: string; name: string; scope: string; createdAt: string; lastUsedAt: string | null }
type Result = { status: "ready"; grants: Grant[] } | { status: "loading" | "off" | "error" }

const formatDate = (value: string | null) => value
  ? new Date(value).toLocaleDateString("ja-JP", { dateStyle: "medium", timeZone: "Asia/Tokyo" })
  : "まだ使われていません"

export function ConnectedApps() {
  const [result, setResult] = useState<Result>({ status: "loading" })
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    if (busy) return
    let pending: AbortController | undefined
    async function load() {
      if (document.hidden) return
      pending?.abort()
      const controller = new AbortController()
      pending = controller
      try {
        const res = await fetch("/api/oauth/grants", {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        })
        if (controller.signal.aborted) return
        if (res.status === 404) { setResult({ status: "off" }); return }
        if (!res.ok) throw new Error()
        const { grants } = await res.json()
        if (controller.signal.aborted) return
        if (!Array.isArray(grants)) throw new Error()
        if (!controller.signal.aborted) setResult({ status: "ready", grants })
      } catch {
        if (!controller.signal.aborted) setResult({ status: "error" })
      }
    }
    // Connection happens in another tab. Only the server can confirm a grant.
    void load()
    window.addEventListener("focus", load)
    document.addEventListener("visibilitychange", load)
    return () => {
      pending?.abort()
      window.removeEventListener("focus", load)
      document.removeEventListener("visibilitychange", load)
    }
  }, [busy, retry])

  async function revoke(grant: Grant) {
    if (busy) return
    setBusy(grant.id)
    setError("")
    try {
      const response = await fetch("/api/oauth/grants", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grantId: grant.id }), signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) throw new Error()
      setResult(old => old.status === "ready" ? { status: "ready", grants: old.grants.filter(g => g.id !== grant.id) } : old)
      toast.success(`${grant.name}との連携を解除しました`)
    } catch {
      setError("解除できたか確認できませんでした。連携状況を読み直してください。")
    } finally { setBusy(null) }
  }

  return <section id="apps" aria-labelledby="apps-heading" className="fine-rule py-5">
    <h2 id="apps-heading" className="title-2 mb-2">連携中のAIアプリ</h2>
    {result.status === "loading" && <p role="status" className="note">連携状況を確認中…</p>}
    {result.status === "off" && <p className="note">この環境ではAI連携を利用できません。</p>}
    {result.status === "ready" && (!result.grants.length
      ? <p className="note">連携中のアプリはありません。</p>
      : result.grants.map(grant => <div key={grant.id} className="py-2">
        <div className="flex items-center justify-between gap-2">
          <strong className="text-lg"><bdi>{grant.name}</bdi></strong>
          <ConfirmAction title="連携を解除しますか？"
            detail={<><bdi>{grant.name}</bdi>からのアクセスを止めます。すでに登録した注文や会計は残ります。</>}
            action="解除する" onConfirm={() => void revoke(grant)}>
            <button type="button" className="outline-action shrink-0 min-h-11" disabled={!!busy}>
              {busy === grant.id ? "解除中…" : "連携を解除"}
            </button>
          </ConfirmAction>
        </div>
        <dl className="note my-2">
          <div className="flex gap-4"><dt>許可した日</dt><dd>{formatDate(grant.createdAt)}</dd></div>
          <div className="flex gap-4"><dt>最後の利用</dt><dd>{formatDate(grant.lastUsedAt)}</dd></div>
        </dl>
        <h3 className="font-semibold">許可した操作</h3>
        <ul className="list-disc pl-5 text-[.9375rem]">
          {grant.scope.split(/\s+/).filter(Boolean).map(scope => <li key={scope}>{scopeTitle(scope)}</li>)}
        </ul>
      </div>))}
    {(result.status === "error" || error) && <div role="alert">
      <p className="form-error">{error || "連携状況を確認できませんでした。"}</p>
      <button type="button" className="action-link" onClick={() => {
        setError(""); setResult({ status: "loading" }); setRetry(value => value + 1)
      }}>連携状況を読み直す</button>
    </div>}
    {result.status === "ready" && !result.grants.length ? <>
      <div className="flex flex-wrap gap-2 mt-3">
        <Link href="/guide/ai#chatgpt" className="outline-action">ChatGPTの設定手順</Link>
        <ClaudeConnect className="outline-action" />
      </div>
      <Link href="/guide/ai#claude-manual" className="action-link mt-1">Claudeで自動入力されないとき</Link>
    </> : result.status !== "off" && result.status !== "loading" &&
      <Link href="/guide/ai#connect" className="action-link mt-1">ChatGPT・Claudeのつなぎ方を見る</Link>}
  </section>
}
