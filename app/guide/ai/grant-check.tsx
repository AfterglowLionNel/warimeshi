"use client"

import Link from "next/link"
import type { useAiConnections } from "@/components/guide/use-ai-connections"

export function GrantCheck({
  result,
  check,
}: {
  result: ReturnType<typeof useAiConnections>["result"]
  check: () => void
}) {
  return (
    <div className="grant-check">
      <div role="status">
        {result.status === "signed-out" && (
          <p>
            <Link
              className="guide-text-link"
              href="/auth/login?redirect=%2Fguide%2Fai%23permission"
            >
              ログイン
            </Link>
            すると、許可したアプリを確認できます。
          </p>
        )}
        {result.status === "off" && <p>この環境ではAI連携を利用できません。</p>}
        {result.status === "error" && (
          <p>連携状況を読み込めませんでした。通信を確認してからもう一度お試しください。</p>
        )}
        {result.status === "ready" &&
          (result.grants.length ? (
            <ul>
              {result.grants.map(({ id, name, scope, active }) => (
                <li key={id}>
                  <bdi className="mr-2">{name}</bdi>
                  {!active
                    ? "接続を確認できません。AIアプリから接続し直してください。"
                    : scope.split(/\s+/).includes("bills.write")
                      ? "連携中・注文の変更を許可済み"
                      : "連携中・注文の変更は未許可"}
                </li>
              ))}
            </ul>
          ) : (
            <p>まだアプリを許可していません。AIアプリから接続を始めてください。</p>
          ))}
      </div>
      <button
        type="button"
        className="action-link"
        onClick={check}
        disabled={result.status === "loading"}
      >
        {result.status === "loading" ? "確認中…" : "連携状況を再確認"}
      </button>
    </div>
  )
}
