"use client"

import Link from "next/link"
import { useState } from "react"

type Grant = { name: string; scope: string }
type Status = "idle" | "loading" | "signed-out" | "off" | "error" | Grant[]

export function GrantCheck() {
  const [result, setResult] = useState<Status>("idle")
  async function check() {
    if (result === "loading") return
    setResult("loading")
    try {
      const response = await fetch("/api/oauth/grants", { cache: "no-store", signal: AbortSignal.timeout(12000) })
      if (response.status === 401) return setResult("signed-out")
      if (response.status === 404) return setResult("off")
      if (!response.ok) throw new Error()
      const data = await response.json()
      setResult(data.grants.map(({ name, scope }: Grant) => ({ name, scope })))
    } catch { setResult("error") }
  }
  return <div className="grant-check">
    <button type="button" className="outline-action" onClick={check} disabled={result === "loading"}>
      {result === "loading" ? "確認中…" : result === "idle" ? "warimeshiで許可したアプリを確認" : "もう一度確認"}
    </button>
    <div role="status">
      {result === "signed-out" && <p><Link className="guide-text-link" href="/auth/login?redirect=%2Fguide%2Fai%23permission">ログイン</Link>してから、もう一度確認してください。</p>}
      {result === "off" && <p>この環境ではAI連携を利用できません。</p>}
      {result === "error" && <p>連携状況を読み込めませんでした。通信を確認してからもう一度お試しください。</p>}
      {Array.isArray(result) && (result.length ? <>
        <ul>{result.map(({ name, scope }, index) => <li key={index}><bdi>{name}</bdi> {scope.split(/\s+/).includes("bills.write") ? "注文の変更を許可済み" : "注文の変更は未許可"}</li>)}</ul>
        <p>実際にテーブルを開けるかは、次の手順で確認します。</p>
      </> : <p>このアカウントで許可したアプリはありません。AIアプリから接続を始めてください。</p>)}
    </div>
  </div>
}
