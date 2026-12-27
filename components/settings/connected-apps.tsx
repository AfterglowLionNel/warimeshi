"use client"

import { useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { scopeTitle } from "@/lib/oauth/scope-labels"
import { ConnectChoices } from "@/components/guide/ai-connect"
import { useAiConnections, type Grant } from "@/components/guide/use-ai-connections"
import { ConfirmAction } from "@/components/layout/controls"

const formatDate = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString("ja-JP", { dateStyle: "medium", timeZone: "Asia/Tokyo" })
    : "まだ使われていません"

export function ConnectedApps() {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState("")
  const { grants, result, setResult, reload } = useAiConnections({ paused: !!busy })

  async function revoke(grant: Grant) {
    if (busy) return
    setBusy(grant.id)
    setError("")
    try {
      const response = await fetch("/api/oauth/grants", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grantId: grant.id }),
        signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) throw new Error()
      setResult(old =>
        old.status === "ready"
          ? { status: "ready", grants: old.grants.filter(g => g.id !== grant.id) }
          : old,
      )
      toast.success(`${grant.name}との連携を解除しました`)
    } catch {
      setError("解除できたか確認できませんでした。連携状況を読み直してください。")
    } finally {
      setBusy(null)
    }
  }

  return (
    <section id="apps" aria-labelledby="apps-heading" className="fine-rule py-5">
      <h2 id="apps-heading" className="title-2 mb-2">
        AIアプリの連携
      </h2>
      {result.status === "loading" && (
        <p role="status" className="note">
          連携状況を確認中…
        </p>
      )}
      {result.status === "off" && <p className="note">この環境ではAI連携を利用できません。</p>}
      {result.status === "signed-out" && (
        <Link href="/auth/login?redirect=%2Fsettings%23apps" className="action-link">
          ログインして確認
        </Link>
      )}
      {result.status === "ready" && (
        <>
          <ConnectChoices grants={grants} />
          <Link href="/guide/ai#connect" className="action-link">
            画像付きの接続手順を見る
          </Link>
          {grants.map(grant => (
            <div key={grant.id} className="fine-rule py-3">
              <p className="note">
                {grant.active ? "連携中" : "接続を確認できません。AIアプリで接続し直してください。"}
              </p>
              <div className="flex items-center justify-between gap-2">
                <strong className="min-w-0 text-lg wrap-anywhere">
                  <bdi>{grant.name}</bdi>
                </strong>
                <ConfirmAction
                  title="連携を解除しますか？"
                  detail={
                    <>
                      <bdi>{grant.name}</bdi>
                      からのアクセスを止めます。すでに登録した注文や会計は残ります。
                    </>
                  }
                  action="解除する"
                  onConfirm={() => void revoke(grant)}
                >
                  <button
                    type="button"
                    className="outline-action shrink-0 min-h-11"
                    disabled={!!busy}
                  >
                    {busy === grant.id ? "解除中…" : "連携を解除"}
                  </button>
                </ConfirmAction>
              </div>
              <dl className="note my-2">
                <div className="flex gap-4">
                  <dt>許可した日</dt>
                  <dd>{formatDate(grant.createdAt)}</dd>
                </div>
                <div className="flex gap-4">
                  <dt>最後の利用</dt>
                  <dd>{formatDate(grant.lastUsedAt)}</dd>
                </div>
              </dl>
              <h3 className="font-semibold">許可した操作</h3>
              <ul className="list-disc pl-5 text-[.9375rem]">
                {grant.scope
                  .split(/\s+/)
                  .filter(Boolean)
                  .map(scope => (
                    <li key={scope}>{scopeTitle(scope)}</li>
                  ))}
              </ul>
            </div>
          ))}
        </>
      )}
      {(result.status === "error" || error) && (
        <div role="alert">
          <p className="form-error">{error || "連携状況を確認できませんでした。"}</p>
          <button
            type="button"
            className="action-link"
            onClick={() => {
              setError("")
              reload()
            }}
          >
            連携状況を読み直す
          </button>
        </div>
      )}
    </section>
  )
}
