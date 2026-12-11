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
  return { type: "box", layout: "horizontal", spacing: "md", contents: [{ ...left, flex: 1 }, { ...right, flex: 0, align: "end" }], ...opts }
}
function vbox(contents: Node[], opts: Node = {}): Node {
  return { type: "box", layout: "vertical", spacing: "sm", contents, ...opts }
}
export function postback(label: string, action: LineAction, displayText?: string): Node {
  return { type: "postback", label: clip(label, 20), data: encodeAction(action), ...(displayText ? { displayText } : {}) }
}
export function uri(label: string, url: string): Node {
  return { type: "uri", label: clip(label, 20), uri: url }
}
function button(action: Node, primary = false): Node {
  return { type: "button", action, height: "sm", style: primary ? "primary" : "secondary", ...(primary ? { color: C.primary } : {}) }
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
  return new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit" }).format(now)
}
function dateLabel(ymd: string) {
  const [, m, d] = ymd.split("-").map(Number)
  return m && d ? `${m}月${d}日` : ymd
}

export type BillLinks = { order: string | null; web: string; settleWeb: string }

/** だれが何を頼んだか（グループでも同じ内容を出す）。 */
export function ordersCard(tableId: string, record: BillRecord, links: BillLinks, now = new Date(), opts: { group?: boolean } = {}): LineMessage {
  const members = record.members
  const shown = members.slice(0, MAX_ROWS)
  const rows: Node[] = []
  for (const m of shown) {
    const items = m.orders.map(o => `${o.itemName || "品名なし"}${o.sharedWith ? `（${o.sharedWith}人で）` : o.quantity > 1 ? ` ×${o.quantity}` : ""}`).join("、")
    rows.push(vbox([row(text(m.name, { weight: "bold" }), text(yen(m.orderSubtotal))), sub(items ? clip(items, 90) : "注文なし")], { spacing: "xs", margin: "md" }))
  }
  if (members.length > shown.length) rows.push(sub(`ほか ${members.length - shown.length}人。全員分は「詳しく見る」から`, { margin: "md" }))
  const b = record.bill
  const breakdown = [`注文 ${yen(b.orderSubtotal)}`, b.coverSubtotal ? `お通し ${yen(b.coverSubtotal)}` : "", b.taxMode === "excluded" && b.taxAmount ? `税 ${yen(b.taxAmount)}` : ""].filter(Boolean).join(" / ")
  const body = [...rows, sep(), row(text("合計", { weight: "bold" }), text(yen(b.totalAmount), { weight: "bold", size: "md" }), { margin: "md" }), sub(breakdown)]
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
  return bubble(`${record.name}の注文 合計${yen(b.totalAmount)}`, [text(record.name, { weight: "bold", size: "lg" }), sub(`${dateLabel(record.eventDate)}${SP}${timeInJapan(now)} 時点`)], body, footer)
}

export type SettlementView = {
  status: "none" | "confirmed" | "stale"
  payers: { name: string; amount: number }[]
  transfers: { paymentId: string; from: string; to: string; amount: number; isPaid: boolean; canToggle: boolean }[]
  payeeNote: string | null
  totalAmount: number
}

export function settlementCard(tableId: string, name: string, view: SettlementView, links: BillLinks): LineMessage {
  const header = [text(name, { weight: "bold", size: "lg" }), sub("精算")]
  if (view.status === "none") {
    return bubble(`${name}の精算`, header, [text("まだ精算していません。幹事が精算すると、だれがだれにいくら送るかがここに出ます。")], [button(uri("精算する", links.settleWeb), true), button(postback("注文履歴", { a: "orders", t: tableId }))])
  }
  const body: Node[] = []
  if (view.status === "stale") body.push(text("精算のあとに注文か参加者が変わりました。幹事が精算をやり直してください。", { color: C.primary }))
  body.push(sub(`店に払った人: ${view.payers.map(p => view.payers.length > 1 ? `${p.name} ${yen(p.amount)}` : p.name).join("、")}`))
  body.push(sep())
  if (view.transfers.length === 0) body.push(text("送る必要のある人はいません。", { margin: "md" }))
  for (const t of view.transfers.slice(0, MAX_ROWS)) {
    body.push(row(text(`${t.from} → ${t.to}`), text(yen(t.amount), { weight: "bold" }), { margin: "md" }))
    const state = sub(t.isPaid ? "支払い済み" : "未払い", { color: t.isPaid ? C.paid : C.sub, flex: 1 })
    body.push(t.canToggle && view.status === "confirmed"
      ? { type: "box", layout: "horizontal", contents: [state, { ...sub(t.isPaid ? "未払いに戻す" : "支払い済みにする", { color: C.primary, align: "end", decoration: "underline" }), flex: 0, action: postback(t.isPaid ? "未払いに戻す" : "支払い済みにする", { a: "paid", t: tableId, p: t.paymentId, v: t.isPaid ? "0" : "1" }) }] }
      : state)
  }
  if (view.payeeNote) body.push(sep(), sub("受け取り先", { margin: "md" }), text(view.payeeNote))
  return bubble(`${name}の精算`, header, body, [button(postback("注文履歴", { a: "orders", t: tableId })), button(uri("精算の画面を開く", links.settleWeb))])
}

export type BillChoice = { id: string; name: string; eventDate: string; total: number; current: boolean }

export function billListCard(bills: BillChoice[], createUrl: string): LineMessage {
  const body: Node[] = bills.length === 0
    ? [text("参加している会計はまだありません。会計を作るか、招待リンクから参加してください。")]
    : bills.slice(0, 10).map((b, i) => ({
      ...row(vbox([text(b.name, { weight: b.current ? "bold" : "regular" }), sub(`${dateLabel(b.eventDate)}${SP}${yen(b.total)}${b.current ? `${SP}選択中` : ""}`)], { spacing: "none" }), text("選ぶ", { color: C.primary, size: "sm" })),
      ...(i ? { margin: "lg" } : {}),
      action: postback(b.name, { a: "select", t: b.id }, `${clip(b.name, 30)}を選ぶ`),
    }))
  return bubble("会計を選ぶ", [text("会計を選ぶ", { weight: "bold", size: "lg" }), sub("新しい順に10件まで。サイトで作った会計が出ないときは「会計を表示」を押してください。")], body, [button(uri("会計を作る", createUrl)), button(postback("会計を表示", { a: "link" }, "会計を表示"))])
}

export function noBillCard(createUrl: string): LineMessage {
  return bubble("会計を選んでください", [text("会計を選んでください", { weight: "bold", size: "lg" })], [text("注文や精算を見る会計が決まっていません。")], [button(postback("会計を選ぶ", { a: "switch" }), true), button(uri("会計を作る", createUrl))])
}

export function welcomeCard(): LineMessage {
  return bubble("warimeshi を LINE で使う", [text("warimeshi を LINE で使う", { weight: "bold", size: "lg" })], [
    text("飲み会の会計を、このトークで作って、注文を入れて、精算まで確認できます。"),
    sub("サイトですでに使っている人は、アカウントをつなぐと今までの会計をそのまま使えます。", { margin: "md" }),
  ], [button(postback("はじめて使う", { a: "start" }, "はじめて使う"), true), button(postback("サイトのアカウントとつなぐ", { a: "link" }, "サイトのアカウントとつなぐ"))])
}

/** 友だち追加したときの紹介。 */
export function introMessage(): LineMessage {
  return plain("友だち追加ありがとうございます。warimeshi は、飲み会の注文と割り勘を記録するサービスです。\n\n下のメニューから使えます。\n・注文する: メニューから選ぶか、品名・金額・数量を入れて注文を登録\n・注文履歴: だれが何を頼んだかと合計\n・精算: だれがだれにいくら送るか\n・招待する: 一緒に飲む人を会計に招待\n・会計の切り替え: 見る会計を選ぶ\n\nメニューやレシートの写真をこのトークに送ると預かり、ChatGPT や Claude で登録できます。グループに招待して「わりめし」と送ると、みんなで注文を確認できます。")
}

export function linkCard(url: string, alreadyLinked = false): LineMessage {
  return bubble("サイトのアカウントとつなぐ", [text("サイトのアカウントとつなぐ", { weight: "bold", size: "lg" })], [
    ...(alreadyLinked ? [sub("サイトで作った会計がここに出ないときは、サイトにログインしてください。LINE でも同じ会計が出るようになります。", { margin: "none" })] : []),
    text("下のボタンからサイトを開き、いつもの方法でログインして「つなぐ」を押してください。"),
    sub("このボタンは10分間だけ使えます。", { margin: "md" }),
  ], [button(uri("サイトを開く", url), true)])
}

export function moreCard(links: { create: string; web: string | null; settings: string; help: string }): LineMessage {
  return bubble("その他", [text("その他", { weight: "bold", size: "lg" })], [sub("写真から注文を入れるときは、ChatGPT か Claude に warimeshi をつなぎ、このトークに写真を送ってください。")], [
    button(uri("会計を作る", links.create)),
    ...(links.web ? [button(uri("サイトで開く", links.web))] : []),
    button(postback("会計を表示", { a: "link" }, "会計を表示")),
    button(uri("AI アプリとつなぐ", links.settings)),
    button(uri("使い方", links.help)),
  ])
}

export function inviteMessages(name: string, inviteUrl: string, hasPassword: boolean, pickerUrl: string | null): LineMessage[] {
  const note = hasPassword ? "\n参加にはパスワードが必要です。パスワードは別に伝えてください。" : ""
  return [
    plain(`「${name}」の招待リンクです。参加してほしい人に送ってください。${note}\n${inviteUrl}`),
    ...(pickerUrl ? [bubble("友だちに送る", [text("友だちを選んで送る", { weight: "bold" })], [sub("LINE の友だちやグループを選んで、招待を送れます。")], [button(uri("友だちを選ぶ", pickerUrl), true)])] : []),
  ]
}

/** グループで使う会計を、幹事が選ぶ。 */
export function groupBindCard(owned: BillChoice[], createUrl: string): LineMessage {
  const body: Node[] = owned.length === 0
    ? [text("あなたが幹事の会計がありません。会計を作ってから、もう一度「わりめし」と送ってください。")]
    : [sub("あなたが幹事の会計から、このグループで使うものを選んでください。グループの全員に、だれが何を頼んだかが見えるようになります。"), ...owned.slice(0, 10).map(b => ({
      ...row(vbox([text(b.name), sub(`${dateLabel(b.eventDate)}${SP}${yen(b.total)}`)], { spacing: "none" }), text("使う", { color: C.primary, size: "sm" })),
      margin: "lg",
      action: postback(b.name, { a: "gbind", t: b.id }, `${clip(b.name, 30)}をこのグループで使う`),
    }))]
  return bubble("このグループで使う会計", [text("このグループで使う会計", { weight: "bold", size: "lg" })], body, [button(uri("会計を作る", createUrl))])
}
