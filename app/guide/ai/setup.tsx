"use client"

import Link from "next/link"
import { useState } from "react"
import { ArrowUpRight } from "lucide-react"
import { CopyAction } from "@/components/layout/controls"

const endpoint = "https://warimeshi.com/api/mcp"

type Provider = "ChatGPT" | "Claude"

export function AiSetup() {
  const [app, setApp] = useState<Provider>("ChatGPT")
  return <section id="connect" aria-labelledby="connect-title" className="guide-section">
    <h2 id="connect-title">AIアプリとつなぐ</h2>
    <p>テーブルに参加したアカウントで<Link className="guide-text-link" href="/auth/login?redirect=%2Fguide%2Fai%23connect">ログイン</Link>します。ゲストで参加した場合は、同じブラウザーで<Link className="guide-text-link" href="/settings#guest">ゲストの記録を引き継いで</Link>から接続してください。</p>
    <div className="text-tabs mt-3" role="group" aria-label="使うAIアプリ">
      {(["ChatGPT", "Claude"] as const).map(name =>
        <button type="button" key={name} aria-pressed={app === name} onClick={() => setApp(name)}>{name}</button>)}
    </div>
    <SetupSteps app={app} />
    <noscript><SetupSteps app="Claude" /></noscript>
    <div aria-live="polite" className="sr-only">{app}の接続手順を表示中</div>
  </section>
}

function SetupSteps({ app }: { app: Provider }) {
  const gpt = app === "ChatGPT"
  return <>
    <div className="guide-pair setup-pair">
      <div>
        <h3>1. {app}で追加画面を開く</h3>
        {gpt ? <p>ブラウザーで「Plugins」を開き、＋ から「Add custom MCP server」を選びます。</p>
          : <p>ブラウザーで「コネクタ」を開き、「＋ 追加」から「カスタムコネクタを追加」を選びます。</p>}
        <a className="action-link" href={gpt ? "https://chatgpt.com/plugins" : "https://claude.ai/customize/connectors"}
          target="_blank" rel="noreferrer">{gpt ? "ChatGPTのPlugins" : "Claudeのコネクタ"}を開く<ArrowUpRight size={16} aria-hidden /></a>
        <h3 className="mt-5">2. 接続先を入力する</h3>
        {gpt ? <p>名前と説明を入れ、「Connection」に下のURLを貼り付けます。認証は「OAuth」です。注意事項を確認し、「Create as a plugin」で作成します。</p>
          : <p>下のURLを貼って「続行」を押します。名前と認証方法を確認し、「追加」のあと「接続」を押します。アプリの登録方法を聞かれたら「自動登録（DCR）」を選びます。</p>}
      </div>
      <figure className="setup-example">
        <figcaption>{app}の入力例</figcaption>
        <dl>
          <dt>名前</dt><dd>warimeshi</dd>
          {gpt && <><dt>説明</dt><dd>注文の記録と割り勘</dd></>}
          <dt>接続先（MCPサーバーのURL）</dt><dd dir="ltr">{endpoint}</dd>
          <dt>認証方法</dt><dd>OAuth</dd>
        </dl>
        <CopyAction text={endpoint} label="接続先のURLをコピー" />
      </figure>
    </div>
    <p className="note">プランや組織の設定によっては追加できない場合や、読み取りだけが許可される場合があります。
      <a className="guide-text-link" href={gpt ? "https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt"
        : "https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp"}
        target="_blank" rel="noreferrer">{app}の公式ヘルプを確認する</a>
    </p>
  </>
}

export function FirstCheck() {
  return <div className="first-check">
    <h3>4. テーブルが見えるか試す</h3>
    <p>ChatGPTではプラグインをインストールし、新しいチャットで「@」からwarimeshiを選びます。Claudeではチャットの「＋」から「コネクタ」を開き、warimeshiをオンにします。</p>
    <div className="guide-speech">warimeshiで、参加中のテーブルを日付と一緒に見せて。</div>
    <CopyAction text="warimeshiで、参加中のテーブルを日付と一緒に見せて。" label="確認用の文をコピー" className="action-link" />
    <p>使いたいテーブルの名前が返ってきたら準備完了です。</p>
  </div>
}
