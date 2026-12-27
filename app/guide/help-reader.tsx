"use client"

import Link from "next/link"
import { useEffect, useState, type ReactNode } from "react"
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  Camera,
  CarTaxiFront,
  ChevronRight,
  CircleHelp,
  MessageCircle,
  MessagesSquare,
  NotebookPen,
  UserRound,
  Utensils,
} from "lucide-react"

const topics = [
  ["group", "グループ", "招待・注文の追加と修正・お会計", Utensils],
  ["taxi", "タクシー割り勘", "途中で降りるときの入力例", CarTaxiFront],
  ["calc", "割り勘計算機", "均等割り・金額の調整・端数", Calculator],
  ["solo", "ソロ注文メモ", "この端末で記録を残す・開く", NotebookPen],
  ["account", "アカウント", "ログイン・ゲストの記録の引き継ぎ", UserRound],
  ["line", "LINEで使う", "テーブルの選択・グループでの注文", MessageCircle],
  ["photo", "LINEで写真を送る", "メニューやレシートをAIで読み取る", Camera],
  ["trouble", "困ったとき", "参加できない・記録が見つからない", CircleHelp],
] as const
type Topic = (typeof topics)[number][0]

export function HelpReader({ chapters }: { chapters: Record<Topic, ReactNode> }) {
  const [selected, setSelected] = useState<Topic | null>(null)
  useEffect(() => {
    let frame = 0
    function showTopic() {
      const key = topics.find(([id]) => "#" + id === location.hash)?.[0] ?? null
      setSelected(key)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        document.getElementById(key ? "title-" + key : "topics")?.focus({ preventScroll: true })
        window.scrollTo({ top: 0, behavior: "instant" })
      })
    }
    if (location.hash) showTopic()
    window.addEventListener("hashchange", showTopic)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("hashchange", showTopic)
    }
  }, [])
  return (
    <main className="work-width wm-guide help-hub" data-reading={!!selected}>
      <div className="help-directory">
        <h1 tabIndex={-1} className="page-title" id="topics">
          <BookOpen size={24} aria-hidden />
          ヘルプ
        </h1>
        <nav aria-label="ヘルプの目次">
          {topics.map(([id, label, hint, Icon]) => (
            <a
              href={"#" + id}
              key={id}
              aria-current={(selected ?? "group") === id ? "location" : undefined}
            >
              <Icon size={19} aria-hidden />
              <span>
                {label}
                <small>{hint}</small>
              </span>
              <ChevronRight size={16} aria-hidden />
            </a>
          ))}
          <Link href="/guide/ai" className="help-to-ai">
            <MessagesSquare size={19} aria-hidden />
            <span>
              AI連携の使い方<small>ChatGPT・Claudeの接続と会話例</small>
            </span>
            <ArrowRight size={16} aria-hidden />
          </Link>
        </nav>
      </div>
      <div className="help-reading">
        <a href="#topics" className="plain-action help-back">
          <ArrowLeft size={16} aria-hidden />
          ヘルプ一覧に戻る
        </a>
        {topics.map(([id]) => (
          <section
            id={id}
            key={id}
            aria-labelledby={"title-" + id}
            data-active={(selected ?? "group") === id}
          >
            {chapters[id]}
          </section>
        ))}
      </div>
    </main>
  )
}
