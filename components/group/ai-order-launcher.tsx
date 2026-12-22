"use client"

import Link from "next/link"
import { ArrowUpRight, MessageSquareText } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { CopyAction } from "@/components/layout/controls"
import { PhotoArt } from "@/components/layout/illustrations"

export function AiOrderLauncher({ table, date, guest, menu = false, className = "outline-action" }: {
  table: string; date?: string | null; guest?: boolean; menu?: boolean; className?: string
}) {
  const name = JSON.stringify(table)
  const request = `warimeshiで${date ? date.slice(0, 10) + "の" : ""}テーブル${name}を探して。${menu
    ? "メニューの写真から品名と単価を読み取って、メニューに登録する前に一覧を見せて。注文は追加しないで。"
    : "これから送る写真やメッセージを注文にまとめて。品名・単価・数量・注文した人と合計を見せて。"}不明点は質問して、私が確認するまで保存しないで。`
  return <Dialog>
    <DialogTrigger asChild>
      <button type="button" className={className}><MessageSquareText size={19} aria-hidden />AIで記録</button>
    </DialogTrigger>
    <DialogContent className="ask-ai">
      <div className="flex items-center gap-2">
        <div className="w-16 shrink-0"><PhotoArt /></div>
        <DialogTitle>AIで{menu ? "メニュー" : "注文"}を記録</DialogTitle>
      </div>
      <DialogDescription className="text-base text-foreground">記録先 <strong className="ml-2">{table}</strong></DialogDescription>
      {guest ? <>
        <p>AIとの連携にはログインが必要です。ログイン後に、設定でこの端末のゲストの記録を引き継げます。</p>
        <Link href="/auth/login?redirect=%2Fsettings%23guest" className="main-action">ログインして設定を開く</Link>
      </> : <>
        <p className="note">{menu ? "依頼文とメニューの写真を" : "依頼文をコピーし、レシートの写真や注文内容と一緒に"}連携したAIに送ってください。</p>
        <p className="rounded-md bg-[var(--wm-surface)] p-4 text-[.94rem]">{request}</p>
        <CopyAction text={request} label="依頼文をコピー" />
        <div className="grid grid-cols-2 gap-2">
          <a href="https://chatgpt.com/" className="outline-action" target="_blank" rel="noreferrer">ChatGPT<ArrowUpRight size={17} /></a>
          <a href="https://claude.ai/new" className="outline-action" target="_blank" rel="noreferrer">Claude<ArrowUpRight size={17} /></a>
        </div>
      </>}
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <Link href="/guide/ai#connect" className="action-link">AIのつなぎ方を画像で見る</Link>
        <Link href={menu ? "/guide/ai#menu" : "/guide/ai#order"} className="plain-action">依頼文の例</Link>
      </div>
    </DialogContent>
  </Dialog>
}
