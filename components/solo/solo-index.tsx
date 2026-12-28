"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, ArrowRight, ChevronRight, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { ConfirmAction, Yen } from "@/components/layout/controls"
import { SiteHeader } from "@/components/layout/site-header"
import { SoloInstructions } from "@/components/guide/solo-instructions"
import { TicketArt } from "@/components/layout/illustrations"
import {
  createSoloSession,
  deleteSoloSession,
  getAllSoloSessions,
  type SoloEntry,
} from "@/lib/hooks/use-solo-session"
import { formatYen } from "@/lib/utils/format"

function dateLabel(timestamp: number) {
  if (!Number.isFinite(timestamp) || Number.isNaN(new Date(timestamp).getTime())) return "日付不明"
  return new Date(timestamp).toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
  })
}
function total({ session }: SoloEntry) {
  return session.orders.reduce((sum, row) => sum + row.lineTotal, 0)
}
function href(entry: SoloEntry) {
  return "/solo/" + encodeURIComponent(entry.id)
}

export function SoloIndex({ history = false }: { history?: boolean }) {
  const router = useRouter()
  const [data, setData] = useState<ReturnType<typeof getAllSoloSessions> | null>(null)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  // Keep the version the person saw when opening the confirmation, even on a storage event.
  const pendingDelete = useRef<SoloEntry | null>(null)
  const refresh = useCallback(() => {
    try {
      setData(getAllSoloSessions())
      setError("")
    } catch {
      setError("このブラウザーの記録を開けません。保存設定を確認してください。")
    }
  }, [])
  useEffect(() => {
    refresh()
    const sync = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith("solo-")) refresh()
    }
    window.addEventListener("storage", sync)
    window.addEventListener("pageshow", refresh)
    return () => {
      window.removeEventListener("storage", sync)
      window.removeEventListener("pageshow", refresh)
    }
  }, [refresh])
  async function start() {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try {
      const id = await createSoloSession()
      router.push("/solo/" + id)
    } catch {
      setError("新しい記録を保存できません。このブラウザーの保存設定と空き容量を確認してください。")
      setBusy(false)
      lock.current = false
    }
  }
  async function remove(entry: SoloEntry) {
    try {
      await deleteSoloSession(entry)
      refresh()
      toast.success("記録を削除しました")
    } catch {
      refresh()
      setError("削除できませんでした。記録が更新されていないか確認してください。")
    }
  }
  const entries = data?.sessions ?? []
  const recent = entries[0]
  const visible = history
    ? entries.filter(entry =>
        [
          entry.session.name,
          dateLabel(entry.session.createdAt),
          ...entry.session.orders.map(o => o.itemName),
        ]
          .join(" ")
          .normalize("NFKC")
          .toLowerCase()
          .includes(query.trim().normalize("NFKC").toLowerCase()),
      )
    : entries.slice(1, 4)

  return (
    <>
      <SiteHeader
        active="/solo"
        help={{ title: "ソロ注文メモの使い方", children: <SoloInstructions /> }}
      />
      <main className="work-width solo-index" data-history={history}>
        <div className="page-heading">
          <div>
            <h1>{history ? "記録の履歴" : "ソロ注文メモ"}</h1>
            {history ? (
              <Link href="/solo" className="plain-action">
                <ArrowLeft size={15} aria-hidden />
                ソロ注文メモ
              </Link>
            ) : (
              <Link href="/solo/history" className="plain-action">
                履歴
                <ChevronRight size={16} aria-hidden />
              </Link>
            )}
          </div>
          <TicketArt stack={history} />
        </div>
        {error && (
          <div role="alert" className="form-error">
            {error}{" "}
            <button className="action-link" type="button" onClick={refresh}>
              読み直す
            </button>
          </div>
        )}
        {!!data?.unreadable && (
          <p role="alert" className="form-error">
            {data.unreadable}件の記録を読み込めませんでした。元のデータは残っています。
          </p>
        )}
        {!data && !error && (
          <p role="status" className="solo-index-loading note mb-4">
            記録を読み込んでいます…
          </p>
        )}
        <div className="solo-index-grid">
          <div className="solo-start">
            {data &&
              !history &&
              (recent ? (
                <Link href={href(recent)} className="receipt solo-resume">
                  <p className="note">前回の続き</p>
                  <h2 className="title-2 mt-1">{recent.session.name}</h2>
                  <div className="receipt-row mt-1">
                    <span className="note">
                      {dateLabel(recent.session.createdAt)} ・ {recent.session.orders.length}件
                    </span>
                    <Yen amount={total(recent)} />
                  </div>
                  <span className="receipt-line flex justify-between items-center font-bold text-primary">
                    記録を開く
                    <ArrowRight size={19} aria-hidden />
                  </span>
                </Link>
              ) : (
                <p className="mb-5">
                  自分の注文を記録すると、合計がすぐに分かります。あとで人数を入れて割り勘もできます。
                </p>
              ))}
            <button
              type="button"
              className={(!history && !recent ? "main-action" : "outline-action") + " w-full"}
              disabled={busy || (!data && !error)}
              onClick={() => void start()}
            >
              <Plus size={18} aria-hidden />
              {busy ? "作成中…" : "新しい記録を始める"}
            </button>
            <p className="line-note">記録はこのブラウザーにだけ保存されます。</p>
          </div>
          <div className="solo-previous">
            {!history && !!visible.length && <h2 className="title-2">最近の記録</h2>}
            {history && !!entries.length && (
              <input
                className="straight-input mt-6"
                type="search"
                placeholder="記録名・品名・日付で検索"
                aria-label="記録名・品名・日付で検索"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            )}
            {history && data && !visible.length && (
              <p className="note mt-6">
                {entries.length
                  ? "一致する記録がありません。"
                  : "このブラウザーにはまだ記録がありません。"}
              </p>
            )}
            <ul className="mt-5">
              {visible.map(entry => (
                <li key={entry.id} className="flex items-center gap-2 fine-rule">
                  <Link href={href(entry)} className="solo-entry">
                    <span className="min-w-0">
                      <strong>{entry.session.name || "名前のない記録"}</strong>
                      <span className="line-note">
                        {dateLabel(entry.session.createdAt)} ・ 注文 {entry.session.orders.length}件
                      </span>
                    </span>
                    <strong>{formatYen(total(entry))}</strong>
                    <ChevronRight size={16} aria-hidden />
                  </Link>
                  {history && (
                    <ConfirmAction
                      title="この記録を削除しますか？"
                      action="削除する"
                      detail={`「${entry.session.name}」の注文とメモがこのブラウザーから消えます。元に戻せません。`}
                      onConfirm={() => {
                        if (pendingDelete.current?.id === entry.id)
                          void remove(pendingDelete.current)
                        pendingDelete.current = null
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          pendingDelete.current = entry
                        }}
                        className="plain-action w-11 shrink-0 text-muted-foreground"
                        aria-label={entry.session.name + "を削除"}
                      >
                        <Trash2 size={18} />
                      </button>
                    </ConfirmAction>
                  )}
                </li>
              ))}
            </ul>
            {!history && !!recent && (
              <Link className="action-link" href="/solo/history">
                すべての履歴を見る
                <ChevronRight size={16} aria-hidden />
              </Link>
            )}
            {!history && (
              <section className="fine-rule mt-6 pt-4">
                <h2 className="font-semibold">AIに注文を記録してもらうには</h2>
                <p className="line-note">
                  グループのテーブルは1人でも使えます。ChatGPTやClaudeと連携すると、レシートの写真からも注文を記録できます。
                </p>
                <Link href="/guide/ai" className="action-link">
                  AI連携の使い方
                  <ArrowRight size={15} aria-hidden />
                </Link>
              </section>
            )}
          </div>
        </div>
      </main>
    </>
  )
}
