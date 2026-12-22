"use client"

import Link from "next/link"
import { useEffect, useState, type ReactNode } from "react"
import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react"
import { CopyAction } from "@/components/layout/controls"
import { Examples, findExample, type ExampleId } from "./examples"
import { GrantCheck } from "./grant-check"
import { ConnectionDemo, CheckDemo, checkText, endpoint, providers, type Provider } from "./walkthrough"

const topics = [
  ["order", "AIでできること"],
  ["connect", "AIに追加する"], ["permission", "アクセスを許可"], ["check", "接続を確認"],
  ["disconnect", "連携を解除"], ["trouble", "困ったとき"],
] as const
type Topic = (typeof topics)[number][0]
function currentTopic(): Topic {
  const id = location.hash.slice(1)
  if (id === "claude" || id === "chatgpt") return "connect"
  return topics.find(([key]) => key === id)?.[0] ?? "order"
}
function rememberProvider(provider: Provider) {
  try { sessionStorage.setItem("wm-guide-provider", provider) } catch { /* optional */ }
}

export function AiSetup({ permission, disconnect, trouble }: {
  permission: ReactNode; disconnect: ReactNode; trouble: ReactNode
}) {
  const [app, setApp] = useState<Provider>("ChatGPT")
  const [example, setExample] = useState<ExampleId>("receipt")
  const [topic, setTopic] = useState<Topic | null>(null)
  useEffect(() => {
    function read() {
      const next = currentTopic()
      setTopic(next)
      if (next === "order") setExample(findExample(location.hash.slice(1)) ?? "receipt")
      if (location.hash === "#claude" || location.hash === "#chatgpt") {
        const provider = location.hash === "#claude" ? "Claude" : "ChatGPT"
        setApp(provider)
        rememberProvider(provider)
      } else {
        try { if (sessionStorage.getItem("wm-guide-provider") === "Claude") setApp("Claude") } catch { /* optional */ }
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
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#"]')
      if (!link || link.target || !link.hash) return
      event.preventDefault()
      if (link.hash !== location.hash) window.history.pushState(null, "", link.hash)
      navigate()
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
  const provider = providers[app]
  const gpt = app === "ChatGPT"
  const tabs = <div className="text-tabs" role="group" aria-label="使うAIアプリ">
    {(["ChatGPT", "Claude"] as const).map(name => <button type="button" key={name} aria-pressed={app === name}
      onClick={() => {
        setApp(name)
        rememberProvider(name)
        if (topic === "connect") window.history.replaceState(null, "", "#" + name.toLowerCase())
      }}>{name}</button>)}
  </div>
  const parts: Record<Topic, ReactNode> = {
    connect: <div className="chapter-pair">
      <div className="guide-instructions">
        <h2>使うAIを選ぶ</h2>
        {tabs}
        <p>{app}のブラウザー版で設定します。{gpt ? "スマホアプリからは追加できません。" : "職場や学校では、管理者による追加が必要な場合があります。"}</p>
        <div className="connection-value" role="group" aria-label="接続先のURL">
          <code dir="ltr">{endpoint}</code>
          <CopyAction text={endpoint} label="コピー" successLabel="コピー済み" className="action-link" />
        </div>
        <a className="outline-action open-provider" href={provider.url} target="_blank" rel="noreferrer">
          {app}の{provider.menu}を開く<ArrowUpRight size={16} aria-hidden />
        </a>
        <ol className="guide-steps guide-after-demo">
          <li>「{gpt ? "＋" : "＋ 追加"}」から「<strong>{provider.add}</strong>」を選びます。</li>
          {gpt ? <>
            <li>名前は <strong>warimeshi</strong>。説明は任意です。「接続」にコピーしたURLを貼り、認証は <strong>OAuth</strong> を選びます。</li>
            <li>注意事項を読み、同意できたらチェックを入れます。「プラグインとして作成」を押し、表示されたツールを確認します。</li>
          </> : <>
            <li>「リモートMCPサーバーURL」にコピーしたURLを貼り、「続行」を押します。</li>
            <li>名前は <strong>warimeshi</strong>、サインインは <strong>OAuth</strong>。登録方法を聞かれたら「自動登録（DCR）」を選びます。</li>
            <li>「追加」を押し、一覧のwarimeshiで「接続」を選びます。</li>
          </>}
        </ol>
        <p className="note guide-after-demo">追加できないときは、{gpt ? "プランと作成権限" : "追加上限と組織の設定"}を
          <a className="guide-text-link" href={provider.help} target="_blank" rel="noreferrer">{app}の公式ヘルプ</a>で確認してください。</p>
        <noscript><p>Claudeでは「コネクタ」の「＋ 追加」からカスタムコネクタを追加します。上記のURLを貼り付けて続行し、名前はwarimeshi、認証はOAuth、自動登録を選んで接続します。</p></noscript>
      </div>
      <ConnectionDemo app={app} />
    </div>,
    permission: <div className="chapter-pair">
      <div className="guide-instructions">
        <h2>warimeshiで許可する</h2>
        <p>テーブルに参加したときと同じGoogleかLINEのアカウントでログインします。許可画面で次の3点を確認します。</p>
        <dl className="permission-points">
          <dt>連携後の戻り先</dt>
          <dd>接続を始めたアプリの名前とドメインが合っていますか。心当たりがなければ「許可しない」を選びます。</dd>
          <dt>ログイン中のアカウント</dt>
          <dd>テーブルが見えるアカウントを使います。ゲストの人は同じブラウザーで<Link href="/settings#guest" className="guide-text-link">記録を引き継いで</Link>から接続します。</dd>
          <dt>許可する操作</dt>
          <dd>注文を追加するには「編集」が必要です。他の人の注文の変更や削除も含むので、許可する前に確認してください。</dd>
        </dl>
        <p>アプリは参加中の全テーブルにアクセスでき、取得した情報は提供元に渡ります。</p>
        <p>同意できたら「許可する」を押し、AIアプリに戻ります。</p>
        <GrantCheck />
      </div>
      {permission}
    </div>,
    check: <div className="chapter-pair">
      <div className="guide-instructions">
        <h2>テーブルが見えるか試す</h2>
        {tabs}
        {gpt ? <p>作成したプラグインをインストールします。新しいチャットで <kbd>@</kbd> を入力し、<strong>warimeshi</strong> を選びます。</p>
          : <p>チャットの <kbd>＋</kbd> から「コネクタ」を開き、<strong>warimeshi</strong> をオンにします。</p>}
        <h3>この文を{app}に送る</h3>
        <div className="sample-request"><p>{checkText}</p>
          <CopyAction text={checkText} label="確認用の文をコピー" className="outline-action w-full" />
        </div>
        <h3>テーブル名と日付を確認</h3>
        <p><Link href="/group" className="guide-text-link">テーブル一覧</Link>と見比べます。正しければ「12月18日の『金曜のごはん』で」のように伝えます。</p>
        <a className="action-link" href="#trouble">テーブルが見つからないとき</a>
      </div>
      <CheckDemo app={app} />
    </div>,
    order: <Examples kind={example} onSelect={id => {
      setExample(id)
      window.history.replaceState(null, "", "#" + id)
    }} />,
    disconnect, trouble,
  }

  return <div id="guide-body" className="guide-body">
    <nav aria-label="AI連携の使い方" className="guide-topics">
      {topics.map(([id, title], n) => <a key={id} href={"#" + id} aria-current={n === index ? "step" : undefined}>
        {n > 0 && n <= 3 && <span>{n}</span>}{title}
      </a>)}
    </nav>
    <label className="topic-picker">
      <span>目次</span>
      <select aria-label="AI連携の目次" value={topic ?? "order"} onChange={event => { location.hash = event.target.value }}>
        {topics.map(([id, title], n) => <option key={id} value={id}>{n > 0 && n <= 3 ? n + ". " : ""}{title}</option>)}
      </select>
      <ChevronDown size={17} aria-hidden />
    </label>
    <div className="guide-chapters">
      {topics.map(([id, title], n) => <section className="guide-chapter" key={id} id={id}
        tabIndex={-1} aria-label={title} hidden={topic !== null && topic !== id}>
        {parts[id]}
        {n <= 3 && <div className="guide-next">
          {n > 1 && <a className="plain-action" href={"#" + topics[n - 1][0]}>戻る</a>}
          <a className="main-action" href={"#" + topics[n === 3 ? 0 : n + 1][0]}>{n === 0 ? "接続手順へ" : n === 3 ? "会話例へ" : "次へ"}<span>{n > 0 && n < 3 && topics[n + 1][1]}</span><ArrowRight size={17} aria-hidden /></a>
        </div>}
      </section>)}
    </div>
  </div>
}
