"use client"

import Link from "next/link"
import { useEffect, useState, type ReactNode } from "react"
import { ArrowUpRight, Check, ChevronDown, MousePointer2, Plus, Plug } from "lucide-react"
import { CopyAction } from "@/components/layout/controls"
import { GrantCheck } from "./grant-check"

const endpoint = "https://warimeshi.com/api/mcp"
const checkText = "warimeshiで、参加中のテーブルを日付と一緒に見せて。まだ注文は入れないで。"
const apps = {
  ChatGPT: {
    url: "https://chatgpt.com/plugins",
    help: "https://help.openai.com/ja-jp/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
    menu: "プラグイン",
    add: "カスタム MCP サーバーを追加",
  },
  Claude: {
    url: "https://claude.ai/customize/connectors",
    help: "https://support.claude.com/ja/articles/11175166-get-started-with-custom-connectors-using-remote-mcp",
    menu: "コネクタ",
    add: "カスタムコネクタを追加",
  },
} as const
type Provider = keyof typeof apps

function rememberProvider(provider: Provider) {
  try { sessionStorage.setItem("wm-guide-provider", provider) } catch { /* Optional preference */ }
}

export function AiSetup({ permission }: { permission: ReactNode }) {
  const [app, setApp] = useState<Provider>("ChatGPT")
  useEffect(() => {
    function readApp() {
      if (location.hash === "#claude" || location.hash === "#chatgpt") {
        const provider = location.hash === "#claude" ? "Claude" : "ChatGPT"
        setApp(provider)
        rememberProvider(provider)
      } else {
        try { if (sessionStorage.getItem("wm-guide-provider") === "Claude") setApp("Claude") } catch { /* The buttons still work. */ }
      }
    }
    readApp()
    window.addEventListener("hashchange", readApp)
    return () => window.removeEventListener("hashchange", readApp)
  }, [])

  return <>
    <section id="connect" aria-labelledby="connect-title">
      <div className="setup-header">
        <h2 id="connect-title">AIアプリとつなぐ</h2>
        <div className="text-tabs" role="group" aria-label="使うAIアプリ">
          {(["ChatGPT", "Claude"] as const).map(name =>
            <button type="button" id={name.toLowerCase()} key={name} aria-pressed={app === name} onClick={() => {
              setApp(name)
              rememberProvider(name)
              window.history.replaceState(null, "", "#" + name.toLowerCase())
            }}>{name}</button>)}
        </div>
      </div>
      <SetupSteps app={app} />
      <noscript><SetupSteps app="Claude" /></noscript>
      <div aria-live="polite" className="sr-only">{app}の接続手順を表示中</div>
    </section>
    <section id="permission" className="guide-section guide-pair permission-pair" aria-labelledby="permission-title">
      <div>
        <h2 id="permission-title">3. warimeshiで許可内容を確認</h2>
        <p>テーブルに参加したときと同じGoogleかLINEのアカウントでログインします。画面に「AIアプリとの連携」と出たら、次の3か所を確認してください。</p>
        <dl className="permission-points">
          <dt>連携後の戻り先</dt>
          <dd>自分で接続を始めたアプリの名前とドメインを確認します。心当たりがなければ「許可しない」を選びます。</dd>
          <dt>ログイン中のアカウント</dt>
          <dd>テーブルが見えるアカウントか確認します。ゲストで参加した人は同じブラウザーで<Link href="/settings#guest" className="guide-text-link">ゲストの記録を引き継いで</Link>から接続します。</dd>
          <dt>許可する操作</dt>
          <dd>注文の追加には「会計・注文・参加者を変更する」が必要です。ほかの人の注文の編集や削除も含まれます。</dd>
        </dl>
        <p>許可すると、アプリはあなたの権限で参加中の複数のテーブルにアクセスできます。取得した情報は提供元に渡ります。</p>
        <p className="mt-3">内容に同意したら「許可する」を押して、AIアプリに戻ります。</p>
        <GrantCheck />
      </div>
      {permission}
    </section>
    <section id="check" className="guide-section guide-pair check-pair" aria-labelledby="check-title">
      <div>
        <h2 id="check-title">4. テーブルが見えるか試す</h2>
        <Activate app={app} />
        <noscript><Activate app="Claude" /></noscript>
        <p className="mt-3">会話例の最初の文をコピーして、{app}に送ります。返ってきたテーブル名と日付をwarimeshiの一覧と照らし合わせてください。</p>
      </div>
      <figure className="trial-example">
        <figcaption className="note">{app}との会話例</figcaption>
        <div className="guide-speech">
          {checkText}
          <CopyAction text={checkText} label="確認用の文をコピー" className="action-link" />
        </div>
        <p>参加中のテーブルは2件です。どちらを使いますか？</p>
        <ul><li><time>12月18日</time><strong>金曜のごはん</strong></li>
          <li><time>12月12日</time>忘年会</li></ul>
        <p className="guide-speech">12月18日の「金曜のごはん」で。</p>
      </figure>
    </section>
  </>
}

function Activate({ app }: { app: Provider }) {
  return app === "ChatGPT"
    ? <p>ChatGPTで作成したプラグインをインストールします。新しいチャットで <kbd>@</kbd> を入力し、<strong>warimeshi</strong> を選びます。</p>
    : <p>Claudeのチャットの <kbd>＋</kbd> から「コネクタ」を開き、<strong>warimeshi</strong> をオンにします。</p>
}

function SetupSteps({ app }: { app: Provider }) {
  const gpt = app === "ChatGPT"
  const provider = apps[app]
  return <div className="guide-pair setup-pair">
    <div className="setup-instructions">
      <h3>1. 接続先のURLをコピー</h3>
      <p>{app}のブラウザー版で設定します。{gpt ? "スマホアプリでは追加できません。" : "職場や学校では、管理者による追加が必要な場合があります。"}</p>
      <div className="connection-value">
        <code dir="ltr">{endpoint}</code>
        <CopyAction text={endpoint} label="接続先のURLをコピー" />
      </div>
      <h3>2. {app}にwarimeshiを追加</h3>
      <a className="outline-action open-provider" href={provider.url} target="_blank" rel="noreferrer">
        {app}の{provider.menu}を開く<ArrowUpRight size={17} aria-hidden />
      </a>
      <ol className="add-steps">
        <li>「{gpt ? "＋" : "＋ 追加"}」から「<strong>{provider.add}</strong>」を選びます。</li>
        {gpt ? <>
          <li>名前は <strong>warimeshi</strong>、説明は任意です。「接続（Connection）」にURLを貼り、認証に <strong>OAuth</strong> を選びます。</li>
          <li>注意事項を読み、同意できる場合はチェックを入れ、「プラグインとして作成」を押します。表示されたツールを確認します。</li>
        </> : <>
          <li>「リモートMCPサーバーURL」にURLを貼り、「続行」を押します。</li>
          <li>名前は <strong>warimeshi</strong>、サインイン方法は <strong>OAuth</strong> です。登録方法を聞かれたら「自動登録（DCR）」を選びます。</li>
          <li>「追加」を押し、一覧のwarimeshiで「接続」を選びます。</li>
        </>}
      </ol>
      <p className="note">追加が見つからない場合は、{gpt ? "Web版で使っているプランと作成権限" : "プランの追加上限と組織の設定"}を
        <a className="guide-text-link" href={provider.help} target="_blank" rel="noreferrer">{app}の公式ヘルプ</a>で確認してください。</p>
    </div>
    <SetupExample app={app} />
  </div>
}

function SetupExample({ app }: { app: Provider }) {
  const provider = apps[app]
  const gpt = app === "ChatGPT"
  return <figure className="setup-example" data-app={app}>
    <figcaption>{app}の画面例 <span>公式の手順をもとに再現</span></figcaption>
    <div className="provider-sketch" role="img" aria-label={gpt
      ? "プラグインの＋でカスタム MCP サーバーを追加。名前はwarimeshi、接続欄にURL、認証はOAuth。"
      : "コネクタの＋追加でカスタムコネクタを追加。URLを入れて続行したら、名前はwarimeshi、サインイン方法はOAuth。"}>
      <div className="provider-top"><strong>{provider.menu}</strong>
        <span><Plus size={17} />{!gpt && "追加"}</span>
      </div>
      <div className="provider-menu"><Plug size={17} />{provider.add}
        <MousePointer2 className="sketch-cursor" size={24} fill="currentColor" />
      </div>
      <div className="provider-form">
        <strong>{provider.add}</strong>
        {gpt && <><span>名前</span><div>warimeshi</div></>}
        <span>{gpt ? "接続（Connection）" : "リモートMCPサーバーURL"}</span>
        <div className="example-url" dir="ltr">{endpoint}</div>
        {!gpt && <><div className="example-submit">続行</div>
          <div className="example-next">続行した後の確認</div>
          <span>名前</span><div>warimeshi</div></>}
        <span>{gpt ? "認証" : "サインイン方法"}</span>
        <div>OAuth <ChevronDown size={15} /></div>
        {gpt ? <div className="example-ack"><Check size={14} /> 理解したうえで続行します</div>
          : <><span>登録方法</span><div>自動登録（DCR）<ChevronDown size={15} /></div></>}
        <div className="example-submit">{gpt ? "プラグインとして作成" : "追加"}</div>
      </div>
    </div>
  </figure>
}
