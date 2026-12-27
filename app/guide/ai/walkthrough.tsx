"use client"

import Image from "next/image"
import {
  ArrowUp,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  Mail,
  Plug,
  Plus,
  Search,
  X,
} from "lucide-react"
import { endpoint, providers, type Provider } from "@/lib/ai-setup"
import { Walkthrough, click, look, scene } from "./demo-player"

export const checkText = "warimeshiで、参加中のテーブルを日付と一緒に見せて。まだ注文は入れないで。"

function Dropdown({
  name,
  label,
  choice,
  choices,
  open,
  selected,
}: {
  name: string
  label: string
  choice: string
  choices: string[]
  open: boolean
  selected: boolean
}) {
  return (
    <>
      <div className="demo-label">{label}</div>
      <div className="demo-dropdown">
        <div className="demo-input" data-target={name} data-align="right">
          {selected ? choice : "選択"}
          <ChevronDown size={15} />
        </div>
        {open && (
          <div className="demo-options">
            {choices.map(item => (
              <div key={item} data-target={item === choice ? name + "-pick" : undefined}>
                {item}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

export function ConnectionDemo({ app, manual = false }: { app: Provider; manual?: boolean }) {
  const gpt = app === "ChatGPT"
  const prefilled = !gpt && !manual
  const provider = providers[app]
  const open = [
    scene(
      gpt ? "「＋」から追加メニューを開く" : "「＋ 追加」からメニューを開く",
      click("plus", 850),
    ),
    scene("「" + provider.add + "」を選ぶ", click("custom", 850)),
  ]
  const oauth = [click("auth", 800), click("auth-pick", 950)]
  const chapters = gpt
    ? [
        ...open,
        scene("名前に warimeshi と入力", click("name", 2000, "warimeshi")),
        scene("接続欄にURLを貼り付ける", click("url", 1600)),
        scene("OAuthを選び、同意ならチェック", ...oauth, click("agree")),
        scene("「プラグインとして作成」を押す", click("submit")),
      ]
    : [
        ...(prefilled
          ? [scene("入力済みの接続先を確認する", look("url", 1800))]
          : [...open, scene("URLを貼り付ける", click("url", 1400))]),
        scene("「続行」を押し、名前を確認する", click("continue"), look("name")),
        scene("サインイン方法は「OAuth」", ...oauth),
        scene(
          "登録方法は「自動登録（DCR）」",
          click("registration", 800),
          click("registration-pick"),
        ),
        scene("追加後に一覧で「接続」を選ぶ", click("submit", 1300), click("connect")),
      ]
  return (
    <Walkthrough
      key={app + (manual ? "-manual" : "")}
      label={app + "に追加する"}
      chapters={chapters}
    >
      {({ done, current, typed }) => (
        <div className="demo-provider" data-app={app}>
          <div className="demo-toolbar">
            <strong>{provider.menu}</strong>
            <span className="demo-plus" data-target="plus">
              <Plus size={17} />
              {!gpt && "追加"}
            </span>
          </div>
          <div className="demo-library">
            <div className="demo-search">
              <Search size={16} />
              {provider.menu}を検索
            </div>
            {!gpt && done("submit") && (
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
          </div>
          {done("plus") && !done("custom") && (
            <div className="demo-menu" data-target="custom">
              <Plug size={17} />
              {provider.add}
            </div>
          )}
          {(prefilled || done("custom")) && (gpt || !done("submit")) && (
            <div className="demo-overlay">
              <div className="demo-window">
                <div className="demo-window-top">
                  <strong>{provider.add}</strong>
                  <X size={16} />
                </div>
                {(gpt || done("continue")) && (
                  <>
                    <div className="demo-label">名前</div>
                    <div className="demo-input" data-target="name" data-align="left">
                      {gpt
                        ? done("name") &&
                          (current === "name" ? (
                            <span className="demo-type">{typed}</span>
                          ) : (
                            "warimeshi"
                          ))
                        : "warimeshi"}
                    </div>
                  </>
                )}
                {(gpt || !done("continue")) && (
                  <>
                    <div className="demo-label">
                      {gpt ? "接続（Connection）" : "リモートMCPサーバーURL"}
                    </div>
                    <div className="demo-input demo-url" data-target="url" data-align="left">
                      {prefilled
                        ? endpoint
                        : done("url") && <span className="demo-paste">{endpoint}</span>}
                    </div>
                  </>
                )}
                {(gpt || done("continue")) && (
                  <Dropdown
                    name="auth"
                    label={gpt ? "認証" : "サインイン方法"}
                    choice="OAuth"
                    choices={gpt ? ["認証なし", "OAuth"] : ["OAuth", "API キー", "サインインなし"]}
                    open={done("auth") && !done("auth-pick")}
                    selected={done("auth-pick")}
                  />
                )}
                {gpt ? (
                  <div className="demo-agree">
                    <i data-target="agree">{done("agree") && <Check size={13} />}</i>
                    理解したうえで続行します
                  </div>
                ) : (
                  done("continue") && (
                    <Dropdown
                      name="registration"
                      label="登録方法"
                      choice="自動登録（DCR）"
                      choices={[
                        "Claude の OAuth クライアント",
                        "自動登録（DCR）",
                        "独自の OAuth クライアント",
                      ]}
                      open={done("registration") && !done("registration-pick")}
                      selected={done("registration-pick")}
                    />
                  )
                )}
                <div
                  className="demo-submit"
                  data-target={gpt || done("continue") ? "submit" : "continue"}
                  data-disabled={
                    gpt
                      ? !done("agree")
                      : done("continue")
                        ? !done("registration-pick")
                        : !prefilled && !done("url")
                  }
                >
                  {gpt ? "プラグインとして作成" : done("continue") ? "追加" : "続行"}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Walkthrough>
  )
}

export function CheckDemo({ app }: { app: Provider }) {
  const gpt = app === "ChatGPT"
  return (
    <Walkthrough
      key={app}
      label={app + "で接続を試す"}
      chapters={[
        gpt
          ? scene("新しいチャットで @ を入力", click("mention"))
          : scene("チャットの「＋」からコネクタを開く", click("plus"), click("connectors")),
        scene("warimeshi を選ぶ", click("pick")),
        scene("確認用の文を送る", click("prompt", 1650), click("send")),
        scene("テーブル名と日付を照らし合わせる", look("date")),
      ]}
    >
      {({ done }) => (
        <div className="demo-chat" data-app={app}>
          <strong>{app}</strong>
          {done("send") && (
            <div className="demo-reply">
              <p className="demo-bubble">{checkText}</p>
              <p>どのテーブルを使いますか？</p>
              <div className="demo-item" data-target="date">
                <span>12月18日</span>金曜のごはん
              </div>
              <div className="demo-item">
                <span>12月12日</span>忘年会
              </div>
            </div>
          )}
          <div className="demo-compose">
            {done("plus") && !done("connectors") && (
              <div className="demo-picker">
                <div data-target="connectors">
                  <Plug size={16} />
                  コネクタ
                  <ChevronRight size={16} />
                </div>
              </div>
            )}
            {(done("mention") || done("connectors")) && !done("pick") && (
              <div className="demo-picker">
                <small>{gpt ? "プラグイン" : "コネクタ"}</small>
                <div data-target="pick">
                  <Plug size={16} />
                  warimeshi
                </div>
              </div>
            )}
            <div data-target={done("pick") ? "prompt" : "mention"} data-align="left">
              {done("prompt") && !done("send") ? (
                <span className="demo-paste">{checkText}</span>
              ) : done("mention") && !done("pick") ? (
                "@"
              ) : (
                <span className="demo-placeholder">メッセージを入力</span>
              )}
            </div>
            <div>
              <Plus size={17} data-target="plus" />
              {done("pick") && <strong>warimeshi</strong>}
              <span
                className="demo-send"
                data-target="send"
                data-disabled={!done("prompt") || done("send")}
              >
                <ArrowUp size={16} />
              </span>
            </div>
          </div>
        </div>
      )}
    </Walkthrough>
  )
}

export function OrderDemo({ receipt }: { receipt: boolean }) {
  const request = receipt
    ? "レシートの焼きおにぎりはみなと、だし巻き卵はあおい。登録前に内訳を見せて。"
    : "みなとに300円の焼きおにぎりを2個。あおいに650円のだし巻き卵を1つ。合計は？"
  return (
    <Walkthrough
      key={String(receipt)}
      label="注文が反映されるまで"
      popupAction="注文の操作例を見る"
      chapters={[
        scene(
          receipt ? "写真と依頼文を送る" : "名前・品名・単価・数量を伝える",
          click("request", 2200),
          click("send"),
        ),
        scene("品名、注文した人、合計を確認", look("total", 2350)),
        scene("問題がなければ登録を依頼", click("approval", 1400), click("save", 850)),
        scene("注文一覧で結果を確認", look("orders")),
      ]}
    >
      {({ done, current }) =>
        current === "orders" ? (
          <div className="demo-orders">
            <Image src="/guide/orders.png" width={700} height={1500} alt="" unoptimized />
          </div>
        ) : (
          <div className="demo-chat">
            <strong>ChatGPT</strong>
            {!done("send") && receipt && (
              <Image
                src="/guide/receipt-sample.png"
                width={150}
                height={154}
                className="demo-receipt"
                alt=""
              />
            )}
            {done("send") && (
              <div className="demo-reply">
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
              </div>
            )}
            <div className="demo-compose">
              <div data-target={done("send") ? "approval" : "request"} data-align="left">
                {done("approval") ? (
                  <span className="demo-paste">この内容で登録して。</span>
                ) : done("request") && !done("send") ? (
                  <span className="demo-paste">{request}</span>
                ) : (
                  <span className="demo-placeholder">メッセージを入力</span>
                )}
              </div>
              <div>
                <Plus size={17} />
                <strong>warimeshi</strong>
                <span
                  className="demo-send"
                  data-target={done("send") ? "save" : "send"}
                  data-disabled={done("send") ? !done("approval") : !done("request")}
                >
                  <ArrowUp size={16} />
                </span>
              </div>
            </div>
          </div>
        )
      }
    </Walkthrough>
  )
}
