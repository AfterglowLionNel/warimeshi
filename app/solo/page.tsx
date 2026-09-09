"use client"

import { useState, useEffect, useCallback } from "react"
import { getAllSoloSessions } from "@/lib/hooks/use-solo-session"
import { formatCurrency } from "@/lib/utils/format"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Plus, History } from "lucide-react"

export default function SoloEntryPage() {
  const router = useRouter()
  const [recent, setRecent] = useState<ReturnType<typeof getAllSoloSessions>>([])
  const [historyError, setHistoryError] = useState(false)
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const loadHistory = useCallback(() => {
    try { setRecent(getAllSoloSessions().slice(0, 3)); setHistoryError(false) }
    catch { setHistoryError(true) }
    finally { setHistoryLoaded(true) }
  }, [])
  useEffect(() => {
    loadHistory()
    window.addEventListener("storage", loadHistory)
    window.addEventListener("focus", loadHistory)
    return () => { window.removeEventListener("storage", loadHistory); window.removeEventListener("focus", loadHistory) }
  }, [loadHistory])

  const handleNewSession = () => {
    const sessionId = crypto.randomUUID()
    router.push(`/solo/${sessionId}`)
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-md px-4 pb-10 pt-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[13px] text-[var(--wm-ink-3)] transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          トップに戻る
        </Link>

        <div className="mt-4">
          <div className="text-[12px] text-[var(--wm-ink-3)]">ソロモード · 自動保存</div>
          <h1 className="mt-1 text-[22px] font-bold tracking-tight">個人用の注文管理</h1>
        </div>

        <p className="mt-4 text-sm leading-7 text-muted-foreground">注文を追加するたび、このブラウザーに保存します。前の会計は、最近の記録や履歴から再開できます。</p>

        {/* メイン CTA */}
        <Button onClick={handleNewSession} className="mt-5 h-12 w-full text-[15px]">
          <Plus className="mr-1 h-4 w-4" />
          新しい会計を作成
        </Button>

        <section className="mt-7" aria-labelledby="recent-solo-heading">
          <h2 id="recent-solo-heading" className="text-base font-bold">最近の会計</h2>
          {!historyLoaded ? <p className="mt-3 text-sm text-muted-foreground">記録を確認しています…</p> : historyError ? <div role="alert" className="mt-3 space-y-2 text-sm"><p>端末の記録を読み込めません。ブラウザーの保存設定を確認してください。</p><Button variant="outline" onClick={loadHistory}>再試行</Button></div> : recent.length ? <ul className="mt-3 divide-y border-y">{recent.map(({ id, session }) => <li key={id}><Link href={`/solo/${id}`} className="flex items-center justify-between gap-4 py-4"><span className="min-w-0 break-words"><span className="block font-semibold">{session.name}</span><span className="mt-1 block text-sm text-muted-foreground">{session.orders.length}品 · 再開する</span></span><span className="wm-num shrink-0 font-semibold">{formatCurrency(session.orders.reduce((sum, order) => sum + order.lineTotal, 0))}</span></Link></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">保存した会計はまだありません。</p>}
        </section>

        {/* 履歴へ */}
        <Link
          href="/solo/history"
          className="mt-3 flex items-center gap-3 rounded-2xl border border-[var(--wm-line)] bg-card p-4 transition hover:border-primary/40 hover:shadow-sm"
        >
          <span
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] text-foreground"
            style={{ background: "var(--wm-surface)" }}
          >
            <History className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <div className="text-[15px] font-semibold">履歴を見る</div>
            <div className="mt-0.5 text-[12px] text-[var(--wm-ink-3)]">保存した会計を再開・削除</div>
          </div>
          <span className="text-[var(--wm-ink-3)]">›</span>
        </Link>

        <p className="mt-6 rounded-[12px] bg-[var(--wm-surface)] p-3 text-center text-[12px] leading-relaxed text-[var(--wm-ink-2)]">
          ※ データは端末に保存され、他のデバイスとは共有されません
        </p>
      </div>
    </main>
  )
}
