"use client"

import Link from "next/link"
import { useState, type MouseEvent, type ReactNode } from "react"
import { ArrowUpRight, Check } from "lucide-react"
import { claudeInstallUrl, copyAndOpen, endpoint, providers, type Provider } from "@/lib/ai-setup"
import { ChatGPTFields } from "./connection-fields"
import type { Grant } from "./use-ai-connections"
import "./ai-connect.css"

const external = { target: "_blank", rel: "noopener noreferrer" }

function ordinaryClick(event: MouseEvent) {
  return (
    !event.defaultPrevented && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
  )
}

export function ClaudeConnect({
  className,
  onStart,
  children,
}: {
  className: string
  onStart?: () => void
  children?: ReactNode
}) {
  return (
    <a
      className={className}
      href={claudeInstallUrl}
      {...external}
      onClick={event => {
        if (ordinaryClick(event)) onStart?.()
      }}
    >
      {children ?? (
        <>
          Claudeに追加
          <ArrowUpRight size={16} aria-hidden />
        </>
      )}
    </a>
  )
}

export const launchMessage = {
  copied: "接続先のURLをコピーしました。",
  manual: "自動でコピーできませんでした。下のURLを選んでコピーしてください。",
}

export function useChatGPTLaunch() {
  const [launched, setLaunched] = useState<keyof typeof launchMessage>()
  async function launch(event: MouseEvent<HTMLAnchorElement>) {
    if (!ordinaryClick(event)) return
    event.preventDefault()
    setLaunched(await copyAndOpen(endpoint, providers.ChatGPT.url))
  }
  return { launched, launch }
}

function ChatGPTNextStep({ guide }: { guide: boolean }) {
  return (
    <>
      <p>「＋」から「{providers.ChatGPT.add}」を選び、次の内容を入力します。</p>
      <ChatGPTFields />
      <div>
        <a href={providers.ChatGPT.url} {...external}>
          ChatGPTを開く
          <ArrowUpRight size={14} aria-hidden />
        </a>
        {guide ? (
          <a href="#chatgpt">続きの手順を見る</a>
        ) : (
          <Link href="/guide/ai#chatgpt">続きの手順を見る</Link>
        )}
      </div>
    </>
  )
}

export function OpenChat({ app, className }: { app: Provider; className: string }) {
  return (
    <a className={className} href={providers[app].chat} {...external}>
      <strong>
        {app}
        <ArrowUpRight size={15} aria-hidden />
      </strong>
      <span>
        <Check size={14} aria-hidden />
        連携中・チャットへ
      </span>
    </a>
  )
}

export function ConnectChoices({
  grants = [],
  guide = false,
}: {
  grants?: Grant[]
  guide?: boolean
}) {
  const { launched, launch } = useChatGPTLaunch()
  const [pressed, setPressed] = useState<Provider>()
  const connected = (app: Provider) => grants.some(g => g.active && g.provider === app)
  const next = pressed && !connected(pressed) ? pressed : undefined
  return (
    <div className="ai-options">
      <div className="ai-choices" role="group" aria-label="使うAIを選ぶ">
        {connected("Claude") ? (
          <OpenChat className="ai-choice linked" app="Claude" />
        ) : (
          <ClaudeConnect
            className="ai-choice"
            onStart={() => {
              if (guide) window.location.hash = "claude"
              else setPressed("Claude")
            }}
          >
            <strong>
              Claude
              <ArrowUpRight size={15} aria-hidden />
            </strong>
          </ClaudeConnect>
        )}
        {connected("ChatGPT") ? (
          <OpenChat className="ai-choice linked" app="ChatGPT" />
        ) : (
          <>
            <a
              className="ai-choice ai-install"
              href={providers.ChatGPT.url}
              {...external}
              onClick={event => {
                setPressed("ChatGPT")
                launch(event)
              }}
              title="接続先のURLをコピーしてChatGPTを開く"
              aria-description="接続先のURLをコピーしてプラグインを開きます"
            >
              <strong>
                ChatGPT
                <ArrowUpRight size={15} aria-hidden />
              </strong>
            </a>
            <noscript>
              <a className="ai-choice" href="/guide/ai#chatgpt">
                ChatGPTの手順
              </a>
            </noscript>
          </>
        )}
      </div>
      <div className="setup-feedback">
        <p role="status">
          {next === "Claude" && (
            <>
              Claudeで「追加」→「接続」を選び、warimeshiで許可します。{" "}
              <Link href="/guide/ai#claude-manual">自動入力されないとき</Link>
            </>
          )}
          {next === "ChatGPT" && launched && launchMessage[launched]}
        </p>
        {next === "ChatGPT" && launched && <ChatGPTNextStep guide={guide} />}
      </div>
    </div>
  )
}
