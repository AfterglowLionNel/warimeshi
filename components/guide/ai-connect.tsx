"use client"

import Link from "next/link"
import { useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react"
import { ArrowUpRight, Check, ChevronRight, Monitor, Share2 } from "lucide-react"
import { claudeInstallUrl, copyAndOpen, endpoint, providers, setupLink, type Provider } from "@/lib/ai-setup"
import { CopyAction } from "@/components/layout/controls"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import type { Grant } from "./use-ai-connections"
import "./ai-connect.css"

const external = { target: "_blank", rel: "noopener noreferrer" }

function ordinaryClick(event: MouseEvent) {
  return !event.defaultPrevented && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
}

export function ClaudeConnect({ className, onStart, children }: {
  className: string; onStart?: () => void; children?: ReactNode
}) {
  return <a className={className} href={claudeInstallUrl} {...external}
    onClick={event => { if (ordinaryClick(event)) onStart?.() }}>
    {children ?? <>Claudeに追加<ArrowUpRight size={16} aria-hidden /></>}
  </a>
}

const subscribe = () => () => {}

export function PcLink() {
  const [error, setError] = useState(false)
  const canShare = useSyncExternalStore(subscribe, () => typeof navigator.share === "function", () => false)
  return <div className="pc-link">
    <div className="pc-address">
      <Monitor size={18} aria-hidden /><bdi dir="ltr">{setupLink.slice(8)}</bdi>
      <CopyAction className="action-link" label="コピー" successLabel="済み" text={setupLink} />
    </div>
    {canShare &&
      <button type="button" className="plain-action pc-share" onClick={async () => {
        setError(false)
        try { await navigator.share({ title: "warimeshiとChatGPTをつなぐ", url: setupLink }) }
        catch (e) { if (!(e instanceof Error && e.name === "AbortError")) setError(true) }
      }}><Share2 size={16} aria-hidden />設定ページを共有</button>}
    {error && <p role="alert" className="note">共有できませんでした。リンクをコピーしてください。</p>}
  </div>
}

function OnPhone() {
  return <Dialog>
    <DialogTrigger asChild>
      <button className="ai-choice ai-phone" type="button">
        <strong>ChatGPT<ChevronRight size={15} aria-hidden /></strong>
        <span>PCでのつなぎ方</span>
      </button>
    </DialogTrigger>
    <DialogContent className="pc-handoff">
      <DialogTitle>ChatGPTとつなぐ</DialogTitle>
      <DialogDescription className="text-base text-foreground">
        初回はPCのブラウザーで、次のアドレスを開いてください。
      </DialogDescription>
      <PcLink />
      <p className="note">PCで「URLをコピーしてChatGPTを開く」を押し、プラグインを追加します。</p>
      <Link className="action-link" href="/guide/ai#chatgpt">画像付きの手順を見る<ChevronRight size={16} aria-hidden /></Link>
    </DialogContent>
  </Dialog>
}

type Feedback = "copied" | "manual" | "claude"

export function useChatGPTLaunch() {
  const [feedback, setFeedback] = useState<Feedback>()
  async function launch(event: MouseEvent<HTMLAnchorElement>) {
    if (!ordinaryClick(event)) return
    event.preventDefault()
    setFeedback(await copyAndOpen(endpoint, "plugins"))
  }
  return { feedback, setFeedback, launch }
}

function LaunchFeedback({ feedback, guide }: { feedback?: Feedback; guide: boolean }) {
  return <div className="setup-feedback" role="status">
    {feedback === "claude" ? <>
      Claudeで「追加」→「接続」を選び、warimeshiで許可します。{" "}
      <Link href="/guide/ai#claude-manual">自動入力されないとき</Link>
    </> : feedback && <>
      {feedback === "copied"
        ? <>URLをコピーしました。「＋」から接続先を追加し、名前を <b>warimeshi</b> にして「接続」欄に貼り付けてください。</>
        : <>自動コピーができませんでした。次のURLを選んでコピーしてください。<code dir="ltr">{endpoint}</code></>}
      <div><a href={providers.ChatGPT.url} {...external}>ChatGPTを開く<ArrowUpRight size={14} aria-hidden /></a>
        {guide ? <a href="#chatgpt">貼り付ける場所を見る</a> : <Link href="/guide/ai#chatgpt">貼り付ける場所を見る</Link>}</div>
    </>}
  </div>
}

export function OpenChat({ app, className }: { app: Provider; className: string }) {
  return <a className={className} href={providers[app].chat} {...external}>
    <strong>{app}<ArrowUpRight size={15} aria-hidden /></strong>
    <span><Check size={14} aria-hidden />連携中・チャットへ</span>
  </a>
}

export function ConnectChoices({ grants = [], guide = false }: { grants?: Grant[]; guide?: boolean }) {
  const { feedback, setFeedback, launch } = useChatGPTLaunch()
  const connected = (app: Provider) => grants.some(g => g.active && g.provider === app)
  return <div className="ai-options">
    <div className="ai-choices" role="group" aria-label="使うAIを選ぶ">
      {connected("Claude") ? <OpenChat className="ai-choice linked" app="Claude" /> :
        <ClaudeConnect className="ai-choice" onStart={() => {
          if (guide) window.location.hash = "claude"
          else setFeedback("claude")
        }}>
          <strong>Claude<ArrowUpRight size={15} aria-hidden /></strong>
          <span>自動入力で追加</span>
        </ClaudeConnect>}
      {connected("ChatGPT") ? <OpenChat className="ai-choice linked" app="ChatGPT" /> : <>
        <a className="ai-choice ai-web" href="/guide/ai#chatgpt" onClick={launch}>
          <strong>ChatGPT<ArrowUpRight size={15} aria-hidden /></strong>
          <span>URLをコピーして開く</span>
        </a>
        {guide ? <a className="ai-choice ai-phone" href="#chatgpt">
          <strong>ChatGPT<ChevronRight size={15} aria-hidden /></strong>
          <span>PCでのつなぎ方</span>
        </a> : <OnPhone />}
        <noscript><a className="ai-choice" href="/guide/ai#chatgpt">ChatGPTの手順</a></noscript>
      </>}
    </div>
    <LaunchFeedback guide={guide} feedback={connected(feedback === "claude" ? "Claude" : "ChatGPT") ? undefined : feedback} />
  </div>
}
