"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

type Grant = { id: string; name: string; scope: string; createdAt: string; lastUsedAt: string | null }

const formatDate = (value: string | null) => value ? new Date(value).toLocaleString("ja-JP", { dateStyle: "medium", timeStyle: "short" }) : "まだ使われていません"

// 設定画面の「連携中の AI アプリ」。連携機能が無効なサーバーでは何も出さない。
export function ConnectedApps() {
  const [grants, setGrants] = useState<Grant[] | null>(null)
  const [enabled, setEnabled] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch("/api/oauth/grants", { cache: "no-store", signal: AbortSignal.timeout(15000) })
      .then(async response => {
        if (cancelled) return
        if (response.status === 404) { setEnabled(false); return }
        const data = await response.json()
        setGrants(Array.isArray(data.grants) ? data.grants : [])
      })
      .catch(() => { if (!cancelled) setGrants([]) })
    return () => { cancelled = true }
  }, [])

  async function revoke(grant: Grant) {
    setBusy(grant.id)
    try {
      const response = await fetch("/api/oauth/grants", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ grantId: grant.id }), signal: AbortSignal.timeout(15000) })
      if (!response.ok) throw new Error()
      setGrants(list => (list ?? []).filter(g => g.id !== grant.id))
      toast.success(`${grant.name} との連携を解除しました`)
    } catch {
      toast.error("解除できませんでした。もう一度お試しください。")
    } finally { setBusy(null) }
  }

  if (!enabled) return null
  return (
    <Card className="max-w-md mx-auto mt-4">
      <CardHeader>
        <CardTitle>連携中の AI アプリ</CardTitle>
        <CardDescription>Claude や ChatGPT などに許可した操作を確認し、不要な連携を解除できます。</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {grants === null ? <p className="text-sm text-muted-foreground" role="status">読み込んでいます</p>
          : grants.length === 0 ? <p className="text-sm text-muted-foreground">連携中の AI アプリはありません。</p>
          : grants.map(grant => (
            <div key={grant.id} className="flex items-start justify-between gap-3 border-t pt-3 first:border-t-0 first:pt-0">
              <div className="min-w-0 text-sm">
                <p className="font-medium break-all">{grant.name}</p>
                <p className="text-muted-foreground">許可: {formatDate(grant.createdAt)}</p>
                <p className="text-muted-foreground">最後の利用: {formatDate(grant.lastUsedAt)}</p>
              </div>
              <Button variant="outline" className="min-h-11 shrink-0" disabled={busy === grant.id} onClick={() => revoke(grant)}>解除</Button>
            </div>
          ))}
      </CardContent>
    </Card>
  )
}
