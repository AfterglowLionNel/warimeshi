import { endpoint, providers, type Provider } from "@/lib/ai-setup"
import { click, enter, look, paste, scene, wait, write, type Chapter, type Shot } from "./script"
import type { Clause } from "./typing"

export const checkText = "warimeshiで、参加中のテーブルを日付と一緒に見せて。まだ注文は入れないで。"

const oauth = [click("auth"), click("auth-pick")]

export function connectionScenes(app: Provider, manual: boolean): Chapter[] {
  const { add } = providers[app]
  const opened = wait(480, "loaded")
  if (app === "ChatGPT")
    return [
      scene("URLをコピーしてChatGPTを開く", click("open"), opened),
      scene(`「＋」から「${add}」を選ぶ`, click("plus"), click("custom")),
      scene("名前に warimeshi と入力", enter("name"), write("warimeshi")),
      scene("接続欄にURLを貼り付ける", enter("url"), paste(endpoint)),
      scene("OAuthを選び、同意ならチェック", ...oauth, click("agree")),
      scene("「プラグインとして作成」を押す", click("submit")),
    ]
  return [
    ...(manual
      ? [
          scene("URLをコピーして、Claudeのコネクタを開く", click("copy"), click("open"), opened),
          scene(`「＋ 追加」から「${add}」を選ぶ`, click("plus"), click("custom")),
          scene("URLを貼り付ける", enter("url"), paste(endpoint)),
        ]
      : [
          scene("「Claudeに追加」を押す", click("open"), opened, wait(260, "custom")),
          scene("入力済みの接続先を確認する", look("url", "text")),
        ]),
    scene("「続行」を押し、名前を確認する", click("continue"), look("name", "text")),
    scene("サインイン方法は「OAuth」", ...oauth),
    scene("登録方法は「自動登録（DCR）」", click("registration"), click("registration-pick")),
    scene("追加後に一覧で「接続」を選ぶ", click("submit"), click("connect")),
  ]
}

const emptied = ({ entries }: Shot) => ({ entries: { ...entries, message: { text: "" } } })
const send = click("send", now => ({
  ...emptied(now),
  sent: [...now.sent, now.entries.message.text],
}))
/** 「@」を打って候補から選ぶと、「@」は消えて、続けて文を打てる。 */
const mention = [
  enter("message"),
  write("@"),
  click("pick", now => ({ ...emptied(now), focus: "message" })),
]

export function checkScenes(app: Provider): Chapter[] {
  const gpt = app === "ChatGPT"
  return [
    scene(`確認用の文をコピーして、${app}に移る`, click("copy"), click("tab-ai")),
    ...(gpt
      ? [
          scene("新しいチャットで @ を入力", ...mention.slice(0, 2)),
          scene("warimeshi を選ぶ", mention[2]),
        ]
      : [
          scene("チャットの「＋」からコネクタを開く", click("plus"), click("connectors")),
          scene("warimeshi をオンにする", click("pick")),
        ]),
    scene(
      "確認用の文を貼り付けて送る",
      ...(gpt ? [] : [enter("message")]),
      paste(checkText),
      send,
      wait(1000, "reply"),
    ),
    scene("テーブル名と日付を照らし合わせる", look("date")),
  ]
}

const requests: Record<"receipt" | "talk", Clause[]> = {
  receipt: [
    ["れしーとの", "レシートの"],
    ["やきおにぎりは", "焼きおにぎりは"],
    "みなと、",
    ["だしまきたまごは", "だし巻き卵は"],
    "あおい。",
    ["とうろくまえに", "登録前に"],
    ["うちわけをみせて。", "内訳を見せて。"],
  ],
  talk: [
    ["みなとに300えんの", "みなとに300円の"],
    ["やきおにぎりを2こ。", "焼きおにぎりを2個。"],
    ["あおいに650えんの", "あおいに650円の"],
    ["だしまきたまごを1つ。", "だし巻き卵を1つ。"],
    ["ごうけいは？", "合計は？"],
  ],
}

export function orderScenes(kind: keyof typeof requests): Chapter[] {
  const request = [write(...requests[kind]), send, wait(1100, "breakdown")]
  return [
    scene("@ を入力して warimeshi を選ぶ", ...mention),
    ...(kind === "receipt"
      ? [
          scene("「＋」からレシートの写真を選ぶ", click("plus"), click("photo"), click("receipt")),
          scene("誰の分かを書いて送る", enter("message"), ...request),
        ]
      : [scene("名前・品名・単価・数量を伝える", ...request)]),
    scene("品名、注文した人、合計を確認", look("total")),
    scene(
      "問題がなければ登録を依頼",
      enter("message"),
      write(["このないようで", "この内容で"], ["とうろくして。", "登録して。"]),
      send,
      wait(1000, "registered"),
    ),
    scene("注文一覧で結果を確認", click("tab-warimeshi"), look("orders")),
  ]
}
