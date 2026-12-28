"use client"

import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Folder,
  Mail,
  Plug,
  Plus,
  Search,
  X,
} from "lucide-react"
import { ValueText } from "@/components/guide/connection-fields"
import { endpoint, providers, type Provider } from "@/lib/ai-setup"
import { Browser, CopyButton, Dropdown, SitePage, Submit, TextField, type Tab } from "./parts"
import { Walkthrough } from "./player"
import { connectionScenes } from "./scenes"
import type { Shot } from "./script"

type ScreenProps = { app: Provider; manual: boolean; shot: Shot }

export function ConnectionDemo({ app, manual = false }: { app: Provider; manual?: boolean }) {
  return (
    <Walkthrough
      key={app + (manual ? "-manual" : "")}
      label={app + "に追加する"}
      chapters={connectionScenes(app, manual)}
    >
      {shot => <ConnectionScreen app={app} manual={manual} shot={shot} />}
    </Walkthrough>
  )
}

export function ConnectionScreen(props: ScreenProps) {
  const { done } = props.shot
  const loaded = done.has("loaded")
  const tabs: Tab[] = [{ id: "warimeshi", name: "warimeshi" }]
  if (!done.has("open"))
    return (
      <Browser tabs={tabs} current="warimeshi">
        <SetupPage {...props} />
      </Browser>
    )
  return (
    <Browser tabs={[...tabs, { id: "ai", name: props.app, loading: !loaded }]} current="ai">
      {loaded && <ProviderPage {...props} />}
    </Browser>
  )
}

/** 手順の横にあるものと同じボタンと、入力する値 */
function SetupPage({ app, manual, shot }: ScreenProps) {
  if (app === "ChatGPT")
    return (
      <SitePage>
        <span className="main-action" data-target="open">
          URLをコピーしてChatGPTを開く
          <ArrowUpRight size={16} />
        </span>
        <dl className="field-values">
          <CopyField field="名前" value="warimeshi" shot={shot} />
          <CopyField field="接続" value={endpoint} shot={shot} />
          <div>
            <dt>認証</dt>
            <dd>
              <span>
                <b>OAuth</b> を選ぶ
              </span>
            </dd>
          </div>
        </dl>
      </SitePage>
    )
  if (!manual)
    return (
      <SitePage>
        <p>Claudeの追加画面に、名前と接続先が入ります。内容を確認してから追加してください。</p>
        <span className="main-action" data-target="open">
          Claudeに追加
          <ArrowUpRight size={16} />
        </span>
      </SitePage>
    )
  return (
    <SitePage>
      <span className="outline-action" data-target="open">
        Claudeのコネクタを開く
        <ArrowUpRight size={16} />
      </span>
      <p>次のURLを貼り付け、「続行」を押します。</p>
      <dl className="field-values">
        <CopyField field="リモートMCPサーバーURL" value={endpoint} shot={shot} />
      </dl>
    </SitePage>
  )
}

function CopyField({ field, value, shot }: { field: string; value: string; shot: Shot }) {
  return (
    <div>
      <dt>{field}</dt>
      <dd>
        <ValueText value={value} />
        <CopyButton className="action-link copy-action" shot={shot} />
      </dd>
    </div>
  )
}

/** アプリの「プラグイン」または「コネクタ」の画面 */
function ProviderPage({ app, manual, shot }: ScreenProps) {
  const { done } = shot
  const gpt = app === "ChatGPT"
  const { menu, add } = providers[app]
  const added = !gpt && done.has("submit")
  return (
    <div className="demo-provider">
      <div className="demo-toolbar">
        <strong>{menu}</strong>
        <span className="demo-plus" data-target="plus">
          <Plus size={17} />
          {!gpt && "追加"}
        </span>
      </div>
      <div className="demo-search">
        <Search size={16} />
        {menu}を検索
      </div>
      {added && (
        <div className="demo-listing">
          <Plug size={20} />
          <strong>warimeshi</strong>
          <span data-target="connect">接続</span>
        </div>
      )}
      <div className="demo-listing">
        <CalendarDays size={20} />
        カレンダー
      </div>
      <div className="demo-listing">
        <Folder size={20} />
        ファイル
      </div>
      <div className="demo-listing">
        <Mail size={20} />
        メール
      </div>
      {done.has("plus") && !done.has("custom") && (
        <div className="demo-menu" data-target="custom">
          <Plug size={17} />
          {add}
        </div>
      )}
      {done.has("custom") && !added && (
        <div className="demo-overlay">
          <div className="demo-window">
            <div className="demo-window-top">
              <strong>{add}</strong>
              <X size={16} />
            </div>
            {gpt ? <ChatGPTForm shot={shot} /> : <ClaudeForm prefilled={!manual} shot={shot} />}
          </div>
        </div>
      )}
    </div>
  )
}

function ChatGPTForm({ shot }: { shot: Shot }) {
  const agreed = shot.done.has("agree")
  return (
    <>
      <TextField name="name" label="名前" shot={shot} />
      <TextField name="url" label="接続（Connection）" shot={shot} />
      <Dropdown
        name="auth"
        label="認証"
        choice="OAuth"
        choices={["認証なし", "OAuth"]}
        shot={shot}
      />
      <div className="demo-agree">
        <i data-target="agree">{agreed && <Check size={13} />}</i>
        理解したうえで続行します
      </div>
      <Submit name="submit" ready={agreed} busy={shot.done.has("submit")}>
        プラグインとして作成
      </Submit>
    </>
  )
}

/** 「Claudeに追加」から開いたときは、接続先が入った状態で始まる。 */
function ClaudeForm({ prefilled, shot }: { prefilled: boolean; shot: Shot }) {
  if (!shot.done.has("continue"))
    return (
      <>
        <TextField
          name="url"
          label="リモートMCPサーバーURL"
          shot={shot}
          value={prefilled ? endpoint : undefined}
        />
        <Submit name="continue" ready={prefilled || Boolean(shot.entries.url)}>
          続行
        </Submit>
      </>
    )
  return (
    <>
      <TextField name="name" label="名前" shot={shot} value="warimeshi" />
      <Dropdown
        name="auth"
        label="サインイン方法"
        choice="OAuth"
        choices={["OAuth", "API キー", "サインインなし"]}
        shot={shot}
      />
      <Dropdown
        name="registration"
        label="登録方法"
        choice="自動登録（DCR）"
        choices={["Claude の OAuth クライアント", "自動登録（DCR）", "独自の OAuth クライアント"]}
        shot={shot}
      />
      <Submit name="submit" ready={shot.done.has("registration-pick")}>
        追加
      </Submit>
    </>
  )
}
