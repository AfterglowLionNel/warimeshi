import { feeLines } from "@/lib/utils/billing"
import "server-only"
import type { BillRecord } from "@/lib/services/record"
import type { LineMessage } from "./client"
import { encodeAction, type LineAction } from "./actions"

// LINE に返すカード（Flex Message）。色はサイトに合わせ、絵文字や飾りのアイコンは使わない。

const C = { text: "#1A1A1A", sub: "#52524E", line: "#E7E5DF", primary: "#B74630", paid: "#3F6B4A" }
const MAX_ROWS = 15
const SP = "\u3000"

type Node = Record<string, unknown>
const yen = (n: number) => `${n.toLocaleString("ja-JP")}円`
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s)

function text(value: string, opts: Node = {}): Node {
  return { type: "text", text: value || " ", wrap: true, color: C.text, size: "sm", ...opts }
}
function sub(value: string, opts: Node = {}): Node {
  return text(value, { color: C.sub, size: "xs", ...opts })
}
function sep(): Node {
  return { type: "separator", color: C.line, margin: "md" }
}
function row(left: Node, right: Node, opts: Node = {}): Node {
  return {
    type: "box",
    layout: "horizontal",
    spacing: "md",
    contents: [
      { ...left, flex: 1 },
      { ...right, flex: 0, align: "end" },
    ],
    ...opts,
  }
}
function vbox(contents: Node[], opts: Node = {}): Node {
  return { type: "box", layout: "vertical", spacing: "sm", contents, ...opts }
}
export function postback(label: string, action: LineAction, displayText?: string): Node {
  return {
    type: "postback",
    label: clip(label, 20),
    data: encodeAction(action),
    ...(displayText ? { displayText } : {}),
  }
}
export function uri(label: string, url: string): Node {
  return { type: "uri", label: clip(label, 20), uri: url }
}
function button(action: Node, primary = false): Node {
  return {
    type: "button",
    action,
    height: "sm",
    style: primary ? "primary" : "secondary",
    ...(primary ? { color: C.primary } : {}),
  }
}
function bubble(altText: string, header: Node[], body: Node[], footer: Node[] = []): LineMessage {
  return {
    type: "flex",
    altText: clip(altText, 400),
    contents: {
      type: "bubble",
      size: "mega",
      header: vbox(header, { paddingBottom: "sm" }),
      body: vbox(body, { paddingTop: "none" }),
      ...(footer.length ? { footer: vbox(footer) } : {}),
    },
  }
}

export function plain(value: string): LineMessage {
  return { type: "text", text: clip(value, 4900) }
}

function timeInJapan(now = new Date()) {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now)
}
function dateLabel(ymd: string) {
  const [, m, d] = ymd.split("-").map(Number)
  return m && d ? `${m}月${d}日` : ymd
}

export type BillLinks = { order: string | null; web: string; settleWeb: string }

/** だれが何を頼んだか（グループでも同じ内容を出す）。 */
export function ordersCard(
  tableId: string,
  record: BillRecord,
  links: BillLinks,
  now = new Date(),
  opts: { group?: boolean } = {},
): LineMessage {
  const members = record.members
  const shown = members.slice(0, MAX_ROWS)
  const rows: Node[] = []
  for (const m of shown) {
    const items = m.orders
      .map(
        o =>
          `${o.itemName || "品名なし"}${o.sharedWith ? `（${o.sharedWith}人で）` : o.quantity > 1 ? ` ×${o.quantity}` : ""}`,
      )
      .join("、")
    rows.push(
      vbox(
        [
          row(text(m.name, { weight: "bold" }), text(yen(m.orderSubtotal))),
          sub(items ? clip(items, 90) : "注文なし"),
        ],
        { spacing: "xs", margin: "md" },
      ),
    )
  }
  if (members.length > shown.length)
    rows.push(
      sub(`ほか ${members.length - shown.length}人。全員分は「詳しく見る」から`, { margin: "md" }),
    )
  const b = record.bill
  const breakdown = [
    `注文 ${yen(b.orderSubtotal)}`,
    ...feeLines(b).map(fee => `${fee.name} ${yen(fee.subtotal)}`),
    b.taxMode === "excluded" && b.taxAmount ? `税 ${yen(b.taxAmount)}` : "",
  ]
    .filter(Boolean)
    .join(" / ")
  const body = [
    ...rows,
    sep(),
    row(
      text("合計", { weight: "bold" }),
      text(yen(b.totalAmount), { weight: "bold", size: "md" }),
      { margin: "md" },
    ),
    sub(breakdown),
  ]
  const footer = opts.group
    ? [
        ...(links.order ? [button(uri("注文する", links.order), true)] : []),
        button(postback("参加する", { a: "gjoin" }, "参加する")),
        button(postback("精算を見る", { a: "settle", t: tableId })),
        button(postback("レシートを登録", { a: "gupload" }, "レシートを登録")),
      ]
    : [
        ...(links.order ? [button(uri("注文する", links.order), true)] : []),
        button(postback("精算を見る", { a: "settle", t: tableId })),
        button(uri("詳しく見る", links.web)),
      ]
  return bubble(
    `${record.name}の注文 合計${yen(b.totalAmount)}`,
    [
      text(record.name, { weight: "bold", size: "lg" }),
      sub(`${dateLabel(record.eventDate)}${SP}${timeInJapan(now)} 時点`),
    ],
    body,
    footer,
  )
}

export type SettlementView = {
  status: "none" | "confirmed" | "stale"
  payers: { name: string; amount: number }[]
  transfers: {
    paymentId: string
    from: string
    to: string
    amount: number
    isPaid: boolean
    canToggle: boolean
  }[]
  payeeNote: string | null
  totalAmount: number
}

export function settlementCard(
  tableId: string,
  name: string,
  view: SettlementView,
  links: BillLinks,
): LineMessage {
  const header = [text(name, { weight: "bold", size: "lg" }), sub("精算")]
  if (view.status === "none") {
    return bubble(
      `${name}の精算`,
      header,
      [text("まだ精算していません。幹事が精算すると、だれがだれにいくら送るかがここに出ます。")],
      [
        button(uri("精算する", links.settleWeb), true),
        button(postback("注文履歴", { a: "orders", t: tableId })),
      ],
    )
  }
  const body: Node[] = []
  if (view.status === "stale")
    body.push(
      text("精算のあとに注文か参加者が変わりました。幹事が精算をやり直してください。", {
        color: C.primary,
      }),
    )
  body.push(
    sub(
      `店に払った人: ${view.payers.map(p => (view.payers.length > 1 ? `${p.name} ${yen(p.amount)}` : p.name)).join("、")}`,
    ),
  )
  body.push(sep())
  if (view.transfers.length === 0) body.push(text("送る必要のある人はいません。", { margin: "md" }))
  for (const t of view.transfers.slice(0, MAX_ROWS)) {
    body.push(
      row(text(`${t.from} → ${t.to}`), text(yen(t.amount), { weight: "bold" }), { margin: "md" }),
    )
    const state = sub(t.isPaid ? "支払い済み" : "未払い", {
      color: t.isPaid ? C.paid : C.sub,
      flex: 1,
    })
    body.push(
      t.canToggle && view.status === "confirmed"
        ? {
            type: "box",
            layout: "horizontal",
            contents: [
              state,
              {
                ...sub(t.isPaid ? "未払いに戻す" : "支払い済みにする", {
                  color: C.primary,
                  align: "end",
                  decoration: "underline",
                }),
                flex: 0,
                action: postback(t.isPaid ? "未払いに戻す" : "支払い済みにする", {
                  a: "paid",
                  t: tableId,
                  p: t.paymentId,
                  v: t.isPaid ? "0" : "1",
                }),
              },
            ],
          }
        : state,
    )
  }
  if (view.payeeNote) body.push(sep(), sub("受け取り先", { margin: "md" }), text(view.payeeNote))
  return bubble(`${name}の精算`, header, body, [
    button(postback("注文履歴", { a: "orders", t: tableId })),
    button(uri("精算の画面を開く", links.settleWeb)),
  ])
}

export type BillChoice = {
  id: string
  name: string
  eventDate: string
  total: number
  current: boolean
}

export type TableMenuLinks = { create: string; edit: string | null }

/** 下部メニューの「テーブル変更」。テーブルを選び直すほか、新規作成・編集・削除ができる。 */
export function billListCard(
  bills: BillChoice[],
  links: TableMenuLinks,
  current: { id: string; name: string; isOwner: boolean } | null,
): LineMessage {
  const body: Node[] =
    bills.length === 0
      ? [
          text(
            "参加しているテーブルはまだありません。テーブルを作るか、招待リンクから参加してください。",
          ),
        ]
      : bills.slice(0, 10).map((b, i) => ({
          ...row(
            vbox(
              [
                text(b.name, { weight: b.current ? "bold" : "regular" }),
                sub(
                  `${dateLabel(b.eventDate)}${SP}${yen(b.total)}${b.current ? `${SP}選択中` : ""}`,
                ),
              ],
              { spacing: "none" },
            ),
            text(b.current ? "" : "選ぶ", { color: C.primary, size: "sm" }),
          ),
          ...(i ? { margin: "lg" } : {}),
          ...(b.current
            ? {}
            : { action: postback(b.name, { a: "select", t: b.id }, `${clip(b.name, 30)}を選ぶ`) }),
        }))
  body.push(
    sub("サイトで作ったテーブルが出ないときは、「テーブルを表示」を押してください。", {
      margin: "lg",
    }),
  )
  const footer = [
    button(uri("新規作成", links.create), true),
    ...(current && links.edit ? [button(uri("編集", links.edit))] : []),
    ...(current?.isOwner ? [button(postback("削除", { a: "delete", t: current.id }, "削除"))] : []),
    button(postback("テーブルを表示", { a: "link" }, "テーブルを表示")),
  ]
  return bubble(
    "テーブル変更",
    [
      text("テーブル変更", { weight: "bold", size: "lg" }),
      sub(current ? `選択中: ${current.name}` : "見るテーブルを選んでください。"),
    ],
    body,
    footer,
  )
}

/** 削除の前の確認。元に戻せないことと、消えるものを書く。 */
export function deleteConfirmCard(
  tableId: string,
  name: string,
  eventDate: string,
  orderCount: number,
): LineMessage {
  return bubble(
    `「${name}」を削除しますか？`,
    [text(`「${clip(name, 40)}」を削除しますか？`, { weight: "bold", size: "lg" })],
    [
      text(
        `${dateLabel(eventDate)}のテーブルです。注文（${orderCount}件）と精算の記録も一緒に消え、元に戻せません。参加者全員の画面から消えます。`,
      ),
    ],
    [
      button(postback("キャンセル", { a: "switch" }, "キャンセル")),
      button(postback("削除する", { a: "deleteok", t: tableId }, "削除する")),
    ],
  )
}

export function noBillCard(createUrl: string): LineMessage {
  return bubble(
    "テーブルを選んでください",
    [text("テーブルを選んでください", { weight: "bold", size: "lg" })],
    [text("参加しているテーブルから選びます。")],
    [
      button(postback("テーブルを選ぶ", { a: "switch" }), true),
      button(uri("テーブルを作成", createUrl)),
    ],
  )
}

export function welcomeCard(): LineMessage {
  return bubble(
    "warimeshi を LINE で使う",
    [text("warimeshi を LINE で使う", { weight: "bold", size: "lg" })],
    [
      text("飲み会のテーブルをこのトークで作り、注文を入れて、精算まで確認できます。"),
      sub("サイトで作ったテーブルを LINE でも見るときは、「テーブルを表示」を押してください。", {
        margin: "md",
      }),
    ],
    [
      button(postback("はじめて使う", { a: "start" }, "はじめて使う"), true),
      button(postback("テーブルを表示", { a: "link" }, "テーブルを表示")),
    ],
  )
}

/** 友だち追加したときの紹介。 */
export function introMessage(guideUrl: string): LineMessage {
  return plain(
    `友だち追加ありがとうございます。warimeshi は、飲み会の注文を記録して、割り勘を計算するサービスです。\n\n下のメニューから使えます。\n・注文する: 品を選ぶか、品名・金額・数量を入れて登録\n・画像から追加: メニューやレシートの写真を送り、あなたの ChatGPT か Claude で読み取って登録\n・注文履歴: だれが何を頼んだかと合計\n・精算: だれがだれにいくら送るか\n・招待する: 一緒に飲む人をテーブルに招待\n・テーブル変更: 見るテーブルを選ぶ、新規作成、編集、削除\n\nグループに招待して「わりめし」と送ると、みんなで注文を確認できます。\n\n使い方: ${guideUrl}`,
  )
}

export function linkCard(url: string, alreadyLinked = false): LineMessage {
  return bubble(
    "サイトのテーブルを表示",
    [text("サイトのテーブルを表示", { weight: "bold", size: "lg" })],
    [
      ...(alreadyLinked
        ? [
            sub(
              "サイトで作ったテーブルがここに出ないときは、サイトにログインしてください。LINE でも同じテーブルを見られるようになります。",
              { margin: "none" },
            ),
          ]
        : []),
      text(
        "下のボタンからサイトを開き、いつもの方法でログインして「LINE にも表示する」を押してください。このトークに戻ると文が入っているので、そのまま送ってください。",
      ),
      sub("このボタンは10分間だけ使えます。", { margin: "md" }),
    ],
    [button(uri("サイトを開く", url), true)],
  )
}

/** サイトから戻ってきた確認の文を受け取ったときに、どのアカウントの内容を表示するかを確かめる。 */
export function linkConfirmCard(
  accountName: string,
  code: string,
  movesTables: number,
): LineMessage {
  return bubble(
    "サイトのテーブルを表示",
    [text("サイトのテーブルを表示", { weight: "bold", size: "lg" })],
    [
      text(`「${clip(accountName, 40)}」のアカウントのテーブルを、この LINE に表示します。`),
      ...(movesTables > 0
        ? [
            sub(
              `この LINE で作ったテーブル（${movesTables}件）も、そのアカウントに移します。元には戻せません。`,
              { margin: "md" },
            ),
          ]
        : []),
      sub("心当たりがないときは、押さないでください。", { margin: "md" }),
    ],
    [button(postback("表示する", { a: "confirm", c: code }, "表示する"), true)],
  )
}

export function moreCard(links: { settings: string; help: string }): LineMessage {
  return bubble(
    "その他",
    [text("その他", { weight: "bold", size: "lg" })],
    [
      sub(
        "写真から注文を入れるには、ChatGPT か Claude で warimeshi を使えるようにしてから、このトークに写真を送ってください。",
      ),
    ],
    [button(uri("ChatGPT・Claude で使う", links.settings)), button(uri("使い方", links.help))],
  )
}

export function inviteMessages(
  name: string,
  inviteUrl: string,
  hasPassword: boolean,
  pickerUrl: string | null,
): LineMessage[] {
  const note = hasPassword ? "\n参加にはパスワードが必要です。パスワードは別に伝えてください。" : ""
  return [
    plain(`「${name}」の招待リンクです。参加してほしい人に送ってください。${note}\n${inviteUrl}`),
    ...(pickerUrl
      ? [
          bubble(
            "友だちに送る",
            [text("友だちを選んで送る", { weight: "bold" })],
            [sub("LINE の友だちやグループを選んで、招待を送れます。")],
            [button(uri("友だちを選ぶ", pickerUrl), true)],
          ),
        ]
      : []),
  ]
}

/** グループで使う会計を、幹事が選ぶ。 */
export function groupBindCard(owned: BillChoice[], createUrl: string): LineMessage {
  const body: Node[] =
    owned.length === 0
      ? [
          text(
            "あなたが幹事のテーブルがありません。テーブルを作ってから、もう一度「わりめし」と送ってください。",
          ),
        ]
      : [
          sub(
            "あなたが幹事のテーブルから、このグループで使うものを選んでください。グループの全員に、だれが何を頼んだかが見えるようになります。",
          ),
          ...owned.slice(0, 10).map(b => ({
            ...row(
              vbox([text(b.name), sub(`${dateLabel(b.eventDate)}${SP}${yen(b.total)}`)], {
                spacing: "none",
              }),
              text("使う", { color: C.primary, size: "sm" }),
            ),
            margin: "lg",
            action: postback(
              b.name,
              { a: "gbind", t: b.id },
              `${clip(b.name, 30)}をこのグループで使う`,
            ),
          })),
        ]
  return bubble(
    "このグループで使うテーブル",
    [text("このグループで使うテーブル", { weight: "bold", size: "lg" })],
    body,
    [button(uri("テーブルを作成", createUrl))],
  )
}

/** 「画像から追加」を押したとき。写真の選択とカメラのボタンを、トークの下に出す。 */
export function photoPickMessage(): LineMessage {
  return {
    type: "text",
    text: "メニューかレシートの写真を選んでください。何枚でもまとめて送れます。",
    quickReply: {
      items: [
        { type: "action", action: { type: "cameraRoll", label: "写真を選ぶ" } },
        { type: "action", action: { type: "camera", label: "撮影する" } },
      ],
    },
  }
}

/** 写真を預かったあとのカード。ボタンを押すと、頼みの文が入った状態で ChatGPT か Claude が開く。 */
export function photoReceivedCard(
  received: number,
  kept: number,
  max: number,
  links: { chatgpt: string; claude: string; settings: string },
  aiConnected: boolean,
): LineMessage {
  return bubble(
    "写真を預かりました",
    [
      text(`写真を${received}枚預かりました`, { weight: "bold", size: "lg" }),
      sub(`預かり中 ${kept}/${max}枚。登録しなくても24時間で消えます。`),
    ],
    [
      text(
        "下のボタンを押すと ChatGPT か Claude が開きます。読み取った内容を確かめて登録すると、このトークに結果が届きます。",
      ),
      ...(aiConnected
        ? []
        : [
            sub(
              "ChatGPT か Claude で warimeshi を使う設定がまだのときは、先に「設定のしかた」を見てください。",
              { margin: "md" },
            ),
          ]),
    ],
    [
      button(uri("ChatGPT で登録", links.chatgpt), true),
      button(uri("Claude で登録", links.claude)),
      ...(aiConnected ? [] : [button(uri("設定のしかた", links.settings))]),
    ],
  )
}
