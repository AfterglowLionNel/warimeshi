"use client"

import type { ReactNode } from "react"
import Image from "next/image"
import { ArrowUp, ChevronRight, ImageIcon, Plug, Plus } from "lucide-react"
import type { Provider } from "@/lib/ai-setup"
import { Browser, CopyButton, SitePage, Typed, type Tab } from "./parts"
import { Walkthrough } from "./player"
import { checkScenes, checkText, orderScenes } from "./scenes"
import type { Shot } from "./script"

const tabsWith = (app: Provider): Tab[] => [
  { id: "warimeshi", name: "warimeshi" },
  { id: "ai", name: app },
]

export function CheckDemo({ app }: { app: Provider }) {
  return (
    <Walkthrough key={app} label={app + "で接続を試す"} chapters={checkScenes(app)}>
      {shot => <CheckScreen app={app} shot={shot} />}
    </Walkthrough>
  )
}

export function CheckScreen({ app, shot }: { app: Provider; shot: Shot }) {
  if (shot.done.has("tab-ai"))
    return (
      <Browser tabs={tabsWith(app)} current="ai">
        <CheckChat app={app} shot={shot} />
      </Browser>
    )
  return (
    <Browser tabs={tabsWith(app)} current="warimeshi">
      <SitePage>
        <strong>この文を{app}に送る</strong>
        <div className="sample-request">
          <p>{checkText}</p>
          <CopyButton
            className="outline-action"
            label="確認用の文をコピー"
            copiedLabel="コピーしました"
            shot={shot}
          />
        </div>
      </SitePage>
    </Browser>
  )
}

function CheckChat({ app, shot }: { app: Provider; shot: Shot }) {
  const { done, sent } = shot
  return (
    <div className="demo-chat">
      <strong>{app}</strong>
      <Messages>
        {sent[0] && <p className="demo-bubble">{sent[0]}</p>}
        {sent[0] && (
          <Reply ready={done.has("reply")}>
            <p>どのテーブルを使いますか？</p>
            <div className="demo-item" data-target="date">
              <span>12月18日</span>金曜のごはん
            </div>
            <div className="demo-item">
              <span>12月12日</span>忘年会
            </div>
          </Reply>
        )}
      </Messages>
      <Composer shot={shot}>
        {app === "ChatGPT" ? <Mentions shot={shot} /> : <Connectors shot={shot} />}
      </Composer>
    </div>
  )
}

/** 「@」を打つと出る候補 */
function Mentions({ shot }: { shot: Shot }) {
  if (shot.entries.message?.text !== "@") return null
  return (
    <div className="demo-picker">
      <small>プラグイン</small>
      <div data-target="pick">
        <Plug size={16} />
        warimeshi
      </div>
    </div>
  )
}

/** 「＋」から開くコネクタの一覧。入力欄を押すまで開いている。 */
function Connectors({ shot: { done, focus } }: { shot: Shot }) {
  if (!done.has("plus") || focus) return null
  if (!done.has("connectors"))
    return (
      <div className="demo-picker">
        <div data-target="connectors">
          <Plug size={16} />
          コネクタ
          <ChevronRight size={16} />
        </div>
      </div>
    )
  if (done.has("send")) return null
  return (
    <div className="demo-picker">
      <small>コネクタ</small>
      <div data-target="pick">
        <Plug size={16} />
        warimeshi
        <i className="demo-switch" data-on={done.has("pick")} />
      </div>
    </div>
  )
}

export function OrderDemo({ receipt }: { receipt: boolean }) {
  return (
    <Walkthrough
      key={String(receipt)}
      label="注文が反映されるまで"
      popupAction="注文の操作例を見る"
      chapters={orderScenes(receipt ? "receipt" : "talk")}
    >
      {shot => <OrderScreen shot={shot} />}
    </Walkthrough>
  )
}

export function OrderScreen({ shot }: { shot: Shot }) {
  const finished = shot.done.has("tab-warimeshi")
  return (
    <Browser tabs={tabsWith("ChatGPT").reverse()} current={finished ? "warimeshi" : "ai"}>
      {!finished && <OrderChat shot={shot} />}
      {/* 始めから読み込んでおき、タブを切り替えたらすぐに見せる。 */}
      <div className="demo-orders" data-target="orders" hidden={!finished}>
        <Image
          src="/guide/orders.png"
          width={700}
          height={1500}
          alt=""
          loading="eager"
          unoptimized
        />
      </div>
    </Browser>
  )
}

function OrderChat({ shot }: { shot: Shot }) {
  const { done, sent } = shot
  const [request, approval] = sent
  const photo = done.has("receipt") && (
    <Image src="/guide/receipt-sample.png" width={56} height={58} className="demo-photo" alt="" />
  )
  return (
    <div className="demo-chat">
      <strong>ChatGPT</strong>
      <Messages>
        {request && (
          <div className="demo-bubble">
            {photo}
            {request}
          </div>
        )}
        {request && (
          <Reply ready={done.has("breakdown")}>
            <p>この2品を「金曜のごはん」に登録しますか？</p>
            <div className="demo-item">
              <span>みなと</span>焼きおにぎり × 2<b>600円</b>
            </div>
            <div className="demo-item">
              <span>あおい</span>だし巻き卵<b>650円</b>
            </div>
            <div className="demo-item" data-target="total">
              合計<b>1,250円</b>
            </div>
          </Reply>
        )}
        {approval && <p className="demo-bubble">{approval}</p>}
        {approval && (
          <Reply ready={done.has("registered")}>
            <p>注文を2件、登録しました。</p>
          </Reply>
        )}
      </Messages>
      <Composer shot={shot} attachment={!request && photo}>
        <Mentions shot={shot} />
        <PhotoPicker shot={shot} />
      </Composer>
    </div>
  )
}

/** 「＋」から写真を選ぶまでの画面 */
function PhotoPicker({ shot: { done } }: { shot: Shot }) {
  if (!done.has("plus") || done.has("receipt")) return null
  if (!done.has("photo"))
    return (
      <div className="demo-picker">
        <div data-target="photo">
          <ImageIcon size={16} />
          写真を追加
        </div>
      </div>
    )
  return (
    <div className="demo-picker demo-files">
      <small>写真を選ぶ</small>
      <Image src="/guide/receipt-sample.png" width={72} height={74} data-target="receipt" alt="" />
      <i />
      <i />
    </div>
  )
}

/** 新しいやり取りが、いつも下に見える。 */
function Messages({ children }: { children: ReactNode }) {
  return (
    <div className="demo-log">
      <div>{children}</div>
    </div>
  )
}

function Reply({ ready, children }: { ready: boolean; children: ReactNode }) {
  return ready ? <div className="demo-reply">{children}</div> : <i className="demo-thinking" />
}

function Composer({
  shot,
  attachment,
  children,
}: {
  shot: Shot
  attachment?: ReactNode
  /** 入力欄の上に開くメニュー */
  children: ReactNode
}) {
  const { done, entries, focus } = shot
  const typed = Boolean(entries.message?.text || entries.message?.draft)
  return (
    <div className="demo-compose" data-focus={focus === "message"}>
      {children}
      {attachment}
      <div data-target="message" data-align="left">
        <Typed
          entry={entries.message}
          focused={focus === "message"}
          placeholder="メッセージを入力"
        />
      </div>
      <div>
        <span className="demo-add" data-target="plus">
          <Plus size={17} />
        </span>
        {done.has("pick") && <strong>warimeshi</strong>}
        <span className="demo-send" data-target="send" data-disabled={!typed}>
          <ArrowUp size={16} />
        </span>
      </div>
    </div>
  )
}
