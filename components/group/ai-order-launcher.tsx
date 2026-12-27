"use client"

import Link from "next/link"
import { useState } from "react"
import { ArrowUpRight, MessageSquareText } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { CopyAction } from "@/components/layout/controls"
import { ConnectChoices } from "@/components/guide/ai-connect"
import { useAiConnections } from "@/components/guide/use-ai-connections"
import { copyAndOpen, providers, type Provider } from "@/lib/ai-setup"
import { PhotoArt } from "@/components/layout/illustrations"

export function AiOrderLauncher({
  table,
  date,
  guest,
  menu = false,
  className = "outline-action",
}: {
  table: string
  date?: string | null
  guest?: boolean
  menu?: boolean
  className?: string
}) {
  const name = JSON.stringify(table)
  const request = `warimeshiで${date ? date.slice(0, 10) + "の" : ""}テーブル${name}を探して。${
    menu
      ? "店名と支店名を伝えたら公式メニューを調べて。写真ならその内容を読んで。品名と単価を見せて、メニューの保存後にボタンで選べる注文画面を開いて。"
      : "これから送る写真やメッセージを注文にまとめて。品名・単価・数量・注文した人と合計を見せて。"
  }不明点は質問して、私が確認するまで保存しないで。`
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={className}>
          <MessageSquareText size={19} aria-hidden />
          AIで記録
        </button>
      </DialogTrigger>
      <DialogContent className="ask-ai">
        <div className="flex items-center gap-2">
          <div className="w-16 shrink-0">
            <PhotoArt />
          </div>
          <DialogTitle>AIで{menu ? "メニュー" : "注文"}を記録</DialogTitle>
        </div>
        <DialogDescription className="text-base text-foreground">
          記録先 <strong className="ml-2">{table}</strong>
        </DialogDescription>
        {guest ? (
          <>
            <p>
              AIとの連携にはログインが必要です。ログイン後に、設定でこの端末のゲストの記録を引き継げます。
            </p>
            <Link href="/auth/login?redirect=%2Fsettings%23guest" className="main-action">
              ログインして設定を開く
            </Link>
          </>
        ) : (
          <OrderActions request={request} menu={menu} />
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <Link href="/guide/ai#connect" className="action-link">
            接続手順を見る
          </Link>
          <Link href={menu ? "/guide/ai#menu" : "/guide/ai#order"} className="plain-action">
            AIでできること
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// Mounted only while the order dialog is open, including when returning from OAuth.
function OrderActions({ request, menu }: { request: string; menu: boolean }) {
  const { result, grants, reload } = useAiConnections()
  if (result.status === "loading")
    return (
      <p className="note" role="status">
        連携状況を確認中…
      </p>
    )
  if (result.status === "signed-out")
    return (
      <Link className="main-action" href="/auth/login?redirect=%2Fsettings%23apps">
        ログインして連携する
      </Link>
    )
  const active = grants.filter(grant => grant.active)
  if (result.status === "ready" && !active.length)
    return (
      <>
        <p>使うAIを選んでください。連携後、この画面から依頼文をコピーできます。</p>
        <ConnectChoices />
        <button type="button" className="plain-action" onClick={reload}>
          連携状況を再確認
        </button>
      </>
    )
  const writable = active.filter(grant => grant.scope.split(/\s+/).includes("bills.write"))
  const apps = (["Claude", "ChatGPT"] as const).filter(app =>
    writable.some(grant => grant.provider === app),
  )
  return (
    <>
      {active.length > 0 && !writable.length && (
        <p>
          連携したAIには注文の変更を許可していません。
          <Link href="/settings#apps" className="action-link">
            許可を確認
          </Link>
        </p>
      )}
      <p className="note">
        依頼文をチャットに貼り付け、
        {menu ? "店名・支店名かメニューの写真" : "レシートの写真や注文内容"}と一緒に送ってください。
      </p>
      <p className="rounded-md bg-[var(--wm-surface)] p-4 text-[.94rem] select-all">{request}</p>
      {apps.length ? (
        <CopyToChat key={request} apps={apps} request={request} />
      ) : (
        <CopyAction text={request} label="依頼文をコピー" />
      )}
    </>
  )
}

function CopyToChat({ apps, request }: { apps: Provider[]; request: string }) {
  const [feedback, setFeedback] = useState<"copied" | "manual">()
  return (
    <div className="order-copy">
      {feedback && (
        <p role="status" className="note mb-2">
          {feedback === "copied"
            ? "コピーしました。チャットに貼り付けてください。"
            : "自動コピーができませんでした。上の依頼文を選んでコピーしてください。"}
        </p>
      )}
      <div className={apps.length === 1 ? "grid" : "ai-choices"}>
        {apps.map(app =>
          feedback ? (
            <a
              className="outline-action"
              key={app}
              href={providers[app].chat}
              target="_blank"
              rel="noopener noreferrer"
            >
              {app}を開く
              <ArrowUpRight size={16} aria-hidden />
            </a>
          ) : (
            <button
              key={app}
              type="button"
              className={apps.length === 1 ? "main-action" : "ai-choice"}
              onClick={async () => setFeedback(await copyAndOpen(request, app))}
            >
              {apps.length === 1 ? (
                <>
                  コピーして{app}を開く
                  <ArrowUpRight size={16} aria-hidden />
                </>
              ) : (
                <>
                  <strong>
                    {app}
                    <ArrowUpRight size={15} aria-hidden />
                  </strong>
                  <span>コピーして開く</span>
                </>
              )}
            </button>
          ),
        )}
      </div>
      <CopyAction text={request} label="依頼文だけコピー" className="plain-action w-full mt-1" />
    </div>
  )
}
