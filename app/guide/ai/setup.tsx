"use client"

import Link from "next/link"
import { useEffect, useState, type ReactNode } from "react"
import { ArrowRight, ChevronDown } from "lucide-react"
import { CopyAction } from "@/components/layout/controls"
import { useSignedIn } from "@/components/layout/header-tools"
import { ConnectChoices } from "@/components/guide/ai-connect"
import { useAiConnections } from "@/components/guide/use-ai-connections"
import { Examples, findExample, type ExampleId } from "./examples"
import { GrantCheck } from "./grant-check"
import type { Provider } from "@/lib/ai-setup"
import { ConnectionInstructions } from "./connection-instructions"
import { CheckDemo } from "./demo/chat"
import { ConnectionDemo } from "./demo/connection"
import { checkText } from "./demo/scenes"

const topics = [
  ["order", "AIでできること"],
  ["connect", "AIに追加する"],
  ["permission", "アクセスを許可"],
  ["check", "接続を確認"],
  ["disconnect", "連携を解除"],
  ["trouble", "困ったとき"],
] as const
type Topic = (typeof topics)[number][0]
function currentTopic(): Topic {
  const id = location.hash.slice(1)
  if (id === "claude" || id === "claude-manual" || id === "chatgpt") return "connect"
  return topics.find(([key]) => key === id)?.[0] ?? "order"
}
function rememberProvider(provider: Provider) {
  try {
    sessionStorage.setItem("wm-guide-provider", provider)
  } catch {
    /* optional */
  }
}

export function AiSetup({
  photo,
  permission,
  disconnect,
  trouble,
}: {
  photo: ReactNode
  permission: ReactNode
  disconnect: ReactNode
  trouble: ReactNode
}) {
  const signedIn = useSignedIn()
  const { grants, result, reload } = useAiConnections({ signedIn })
  const [app, setApp] = useState<Provider>("ChatGPT")
  const [manual, setManual] = useState(false)
  const [example, setExample] = useState<ExampleId>()
  const [topic, setTopic] = useState<Topic | null>(null)
  useEffect(() => {
    function read() {
      const next = currentTopic()
      setTopic(next)
      if (next === "order") setExample(findExample(location.hash.slice(1)))
      const viaManual = location.hash === "#claude-manual"
      setManual(viaManual)
      if (viaManual || location.hash === "#claude" || location.hash === "#chatgpt") {
        const provider = location.hash === "#chatgpt" ? "ChatGPT" : "Claude"
        setApp(provider)
        rememberProvider(provider)
      } else {
        try {
          setApp(sessionStorage.getItem("wm-guide-provider") === "ChatGPT" ? "ChatGPT" : "Claude")
        } catch {
          /* optional */
        }
      }
    }
    let frame = 0
    function navigate() {
      read()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        document.getElementById(currentTopic())?.focus({ preventScroll: true })
        window.scrollTo({ top: 0, behavior: "instant" })
      })
    }
    // A chapter is a new view, even when its hash already matches the URL.
    // Skip the browser's jump to the section in the middle of the guide.
    const guide = document.getElementById("guide-body")?.closest<HTMLElement>("main")
    function follow(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      )
        return
      const link =
        event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#"]')
      if (!link || link.target || !link.hash) return
      event.preventDefault()
      if (link.hash !== location.hash) location.hash = link.hash
      else navigate()
    }
    if (location.hash) navigate()
    else read()
    guide?.addEventListener("click", follow)
    window.addEventListener("hashchange", navigate)
    return () => {
      cancelAnimationFrame(frame)
      guide?.removeEventListener("click", follow)
      window.removeEventListener("hashchange", navigate)
    }
  }, [])
  const index = topics.findIndex(([key]) => key === (topic ?? "order"))
  const gpt = app === "ChatGPT"
  const tabs = (
    <div className="text-tabs" role="group" aria-label="使うAIアプリ">
      {(["Claude", "ChatGPT"] as const).map(name => (
        <button
          type="button"
          key={name}
          aria-pressed={app === name}
          onClick={() => {
            setApp(name)
            setManual(false)
            rememberProvider(name)
            if (topic === "connect") location.replace("#" + name.toLowerCase())
          }}
        >
          {name}
        </button>
      ))}
    </div>
  )
  const parts: Record<Topic, ReactNode> = {
    connect: (
      <div className="chapter-pair">
        <div className="guide-instructions">
          <h2>使うAIを選ぶ</h2>
          {tabs}
          <ConnectionInstructions
            key={app}
            app={app}
            manual={manual}
            connected={grants.some(g => g.active && g.provider === app)}
          />
        </div>
        <ConnectionDemo app={app} manual={manual} />
      </div>
    ),
    permission: (
      <div className="chapter-pair">
        <div className="guide-instructions">
          <h2>warimeshiで許可する</h2>
          <p>
            テーブルに参加したときと同じGoogleかLINEのアカウントでログインします。許可画面で次の3点を確認します。
          </p>
          <dl className="permission-points">
            <dt>連携後の戻り先</dt>
            <dd>
              接続を始めたアプリの名前とドメインが合っていますか。心当たりがなければ「許可しない」を選びます。
            </dd>
            <dt>ログイン中のアカウント</dt>
            <dd>
              テーブルが見えるアカウントを使います。ゲストの人は同じブラウザーで
              <Link href="/settings#guest" className="guide-text-link">
                記録を引き継いで
              </Link>
              から接続します。
            </dd>
            <dt>許可する操作</dt>
            <dd>
              注文を追加するには「編集」が必要です。他の人の注文の変更や削除も含むので、許可する前に確認してください。
            </dd>
          </dl>
          <p>アプリは参加中の全テーブルにアクセスでき、取得した情報は提供元に渡ります。</p>
          <p>同意できたら「許可する」を押し、AIアプリに戻ります。</p>
          <GrantCheck result={result} check={reload} />
        </div>
        {permission}
      </div>
    ),
    check: (
      <div className="chapter-pair">
        <div className="guide-instructions">
          <h2>テーブルが見えるか試す</h2>
          {tabs}
          {gpt ? (
            <p>
              作成したプラグインをインストールします。新しいチャットで <kbd>@</kbd> を入力し、
              <strong>warimeshi</strong> を選びます。
            </p>
          ) : (
            <p>
              チャットの <kbd>＋</kbd> から「コネクタ」を開き、<strong>warimeshi</strong>{" "}
              をオンにします。
            </p>
          )}
          <h3>この文を{app}に送る</h3>
          <div className="sample-request">
            <p>{checkText}</p>
            <CopyAction
              text={checkText}
              label="確認用の文をコピー"
              className="outline-action w-full"
            />
          </div>
          <h3>テーブル名と日付を確認</h3>
          <p>
            <Link href="/group" className="guide-text-link">
              テーブル一覧
            </Link>
            と見比べます。正しければ「12月18日の『金曜のごはん』で」のように伝えます。
          </p>
          <a className="action-link" href="#trouble">
            テーブルが見つからないとき
          </a>
        </div>
        <CheckDemo app={app} />
      </div>
    ),
    order: <Examples kind={example} />,
    disconnect,
    trouble,
  }

  return (
    <>
      <div className="ai-heading">
        <div>
          <h1 className="page-title">AIで記録する方法</h1>
          <p>注文や写真は、連携したChatGPTやClaudeのチャットに送ります。</p>
          <div className="ai-start">
            <a href="#connect" className="action-link">
              接続手順へ
              <ArrowRight size={16} aria-hidden />
            </a>
            <ConnectChoices grants={grants} guide />
          </div>
          <a href="#order" className="action-link">
            会話例とできることを見る
            <ArrowRight size={15} aria-hidden />
          </a>
        </div>
        {photo}
      </div>
      <div id="guide-body" className="guide-body">
        <nav aria-label="AI連携の使い方" className="guide-topics">
          {topics.map(([id, title], n) => (
            <a key={id} href={"#" + id} aria-current={n === index ? "step" : undefined}>
              {n > 0 && n <= 3 && <span>{n}</span>}
              {title}
            </a>
          ))}
        </nav>
        <label className="topic-picker">
          <span>目次</span>
          <select
            aria-label="AI連携の目次"
            value={topic ?? "order"}
            onChange={event => {
              location.hash = event.target.value
            }}
          >
            {topics.map(([id, title], n) => (
              <option key={id} value={id}>
                {n > 0 && n <= 3 ? n + ". " : ""}
                {title}
              </option>
            ))}
          </select>
          <ChevronDown size={17} aria-hidden />
        </label>
        <div className="guide-chapters">
          {topics.map(([id, title], n) => (
            <section
              className="guide-chapter"
              key={id}
              id={id}
              tabIndex={-1}
              aria-label={title}
              hidden={topic !== null && topic !== id}
            >
              {parts[id]}
              {n > 0 && n <= 3 && (
                <div className="guide-next">
                  {n > 1 && (
                    <a className="plain-action" href={"#" + topics[n - 1][0]}>
                      戻る
                    </a>
                  )}
                  <a className="main-action" href={"#" + topics[n === 3 ? 0 : n + 1][0]}>
                    {n === 3 ? "会話例へ" : "次へ"}
                    <span>{n < 3 && topics[n + 1][1]}</span>
                    <ArrowRight size={17} aria-hidden />
                  </a>
                </div>
              )}
            </section>
          ))}
        </div>
      </div>
    </>
  )
}
