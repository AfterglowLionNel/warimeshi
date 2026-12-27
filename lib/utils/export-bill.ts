import { feeLines, type Bill } from "./billing"
import { formatEventDate } from "./format-settlement"

// 会計の内容を、そのまま貼れる文章にする（MCP の export_bill）。
// text は等幅で桁がそろう表、markdown は Markdown の表。金額は受け取った値をそのまま並べ、ここでは計算し直さない。

export type ExportFormat = "text" | "markdown"
export const EXPORT_SECTIONS = [
  "summary",
  "members",
  "transfers",
  "orders_by_member",
  "orders_by_item",
] as const
export type ExportSection = (typeof EXPORT_SECTIONS)[number]

export type ExportRecord = {
  name: string
  eventDate: string
  bill: Pick<
    Bill,
    | "orderSubtotal"
    | "coverCount"
    | "coverUnitPrice"
    | "coverSubtotal"
    | "chargeCount"
    | "chargeUnitPrice"
    | "chargeSubtotal"
    | "taxMode"
    | "taxRate"
    | "taxAmount"
    | "totalAmount"
  >
  settlement: "none" | "confirmed" | "stale"
  payerName: string | null
  payers: { name: string; amount: number }[]
  payeeNote: string | null
  adjustments: string[]
  members: {
    name: string
    isPayer: boolean
    amount: number | null
    paid: boolean | null
    orderSubtotal: number
    orders: {
      itemName: string | null
      quantity: number
      amount: number
      sharedWith: number | null
    }[]
  }[]
  transfers: { from: string; to: string; amount: number; isPaid: boolean }[]
  items: { itemName: string | null; unitPrice: number | null; quantity: number; amount: number }[]
}

const NAME_MAX_WIDTH = 40

function isZeroWidth(code: number) {
  return (
    (code >= 0x0300 && code <= 0x036f) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0xfe00 && code <= 0xfe0f) ||
    code === 0x3099 ||
    code === 0x309a ||
    code === 0xfeff
  )
}
function isWide(code: number) {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0x303e) ||
    (code >= 0x3041 && code <= 0x33ff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xa000 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe4f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff) ||
    (code >= 0x20000 && code <= 0x3fffd)
  )
}

/** 等幅で表示したときの幅。全角の文字は2、半角は1。 */
export function displayWidth(text: string) {
  let width = 0
  for (const ch of text) {
    const code = ch.codePointAt(0)!
    width += isZeroWidth(code) ? 0 : isWide(code) ? 2 : 1
  }
  return width
}

// 改行・タブなどの制御文字と、行や段落の区切りの文字を空白にして1行にする。
function flatten(value: string) {
  let out = ""
  for (const ch of value) {
    const code = ch.codePointAt(0)!
    out += code < 0x20 || code === 0x7f || code === 0x2028 || code === 0x2029 ? " " : ch
  }
  return out.replace(/ {2,}/g, " ").trim()
}

// 利用者が入力した文字列を1行のセルにする。改行と制御文字は空白にし、長すぎる名前は切る。
function cell(value: string, maxWidth = NAME_MAX_WIDTH) {
  const flat = flatten(value)
  if (displayWidth(flat) <= maxWidth) return flat
  let out = ""
  for (const ch of flat) {
    if (displayWidth(out + ch) > maxWidth - 2) break
    out += ch
  }
  return out + ".."
}
// text 形式はコードブロックに入れて見せるので、ブロックを閉じてしまう文字だけ置き換える。
const textCell = (value: string) => cell(value).replace(/`/g, "'")
// Markdown では、表や書式の記号として読まれる文字を打ち消す。
const mdCell = (value: string) => cell(value, 80).replace(/([\\|`*_[\]<>#~])/g, "\\$1")

const yen = (amount: number) => `${amount.toLocaleString("ja-JP")}円`

type Column = { header: string; right?: boolean }

// widthRows: 幅を決めるのに使う行。同じ形の表をいくつも並べるとき、全部の行を渡すと列の位置がそろう。
function textTable(columns: Column[], rows: string[][], indent = "", widthRows: string[][] = rows) {
  const widths = columns.map((column, i) =>
    Math.max(displayWidth(column.header), ...widthRows.map(row => displayWidth(row[i] ?? ""))),
  )
  const pad = (value: string, i: number) => {
    const space = " ".repeat(Math.max(0, widths[i] - displayWidth(value)))
    return columns[i].right ? space + value : value + space
  }
  const line = (cells: string[]) => (indent + cells.map(pad).join("  ")).replace(/\s+$/, "")
  return [
    line(columns.map(column => column.header)),
    indent + widths.map(width => "-".repeat(width)).join("  "),
    ...rows.map(line),
  ]
}

function markdownTable(columns: Column[], rows: string[][]) {
  return [
    `| ${columns.map(column => column.header).join(" | ")} |`,
    `| ${columns.map(column => (column.right ? "---:" : "---")).join(" | ")} |`,
    ...rows.map(row => `| ${row.join(" | ")} |`),
  ]
}

function settlementLabel(record: ExportRecord) {
  if (record.settlement === "confirmed") return "確定済み"
  if (record.settlement === "stale")
    return "精算のあとに注文か参加者が変わっています（金額は精算したときのもの）"
  return "まだ精算していません"
}

function paidLabel(member: ExportRecord["members"][number]) {
  if (member.isPayer) return "店に払った"
  if (member.paid === true) return "支払い済み"
  if (member.paid === false) return "未払い"
  return "-"
}

const itemLabel = (name: string | null, sharedWith: number | null = null) =>
  `${name?.trim() || "（品名なし）"}${sharedWith && sharedWith > 1 ? `（${sharedWith}人でシェア）` : ""}`

export function formatBillExport(
  record: ExportRecord,
  options: { format?: ExportFormat; sections?: readonly ExportSection[] } = {},
) {
  const markdown = options.format === "markdown"
  const wanted = new Set<ExportSection>(
    options.sections?.length ? options.sections : EXPORT_SECTIONS,
  )
  const esc = markdown ? mdCell : textCell
  const table = (columns: Column[], rows: string[][], indent = "", widthRows?: string[][]) =>
    markdown ? markdownTable(columns, rows) : textTable(columns, rows, indent, widthRows)
  const settled = record.settlement !== "none"
  const priceMode = record.bill.taxMode === "excluded" ? "税抜" : "税込"
  const lines: string[] = []
  const heading = (title: string) => {
    if (lines.length) lines.push("")
    lines.push(markdown ? `## ${title}` : `■ ${title}`)
    if (markdown) lines.push("")
  }

  // 会計名と日付は、どの組み合わせでも先頭に出す。
  const date = formatEventDate(record.eventDate)
  lines.push(markdown ? `# ${esc(record.name)}` : `${esc(record.name)}${date ? `  ${date}` : ""}`)
  if (markdown && date) lines.push("", date)

  if (wanted.has("summary")) {
    const bill = record.bill
    const rows: string[][] = [[`注文（${priceMode}）`, yen(bill.orderSubtotal)]]
    for (const fee of feeLines(bill))
      rows.push([`${fee.name} ${fee.count}人 x ${yen(fee.unitPrice)}`, yen(fee.subtotal)])
    if (bill.taxMode === "excluded") rows.push([`消費税 ${bill.taxRate}%`, yen(bill.taxAmount)])
    rows.push(["合計", yen(bill.totalAmount)])
    heading("合計")
    lines.push(...table([{ header: "内訳" }, { header: "金額", right: true }], rows))
    lines.push("")
    const notes = [`精算: ${settlementLabel(record)}`]
    if (settled && record.payers.length > 1)
      notes.push(
        `店に払った人: ${record.payers.map(p => `${esc(p.name)} ${yen(p.amount)}`).join("、")}`,
      )
    else if (settled && record.payerName) notes.push(`店に払った人: ${esc(record.payerName)}`)
    if (record.payeeNote?.trim()) notes.push(`受け取り先: ${esc(record.payeeNote)}`)
    for (const text of record.adjustments) notes.push(`調整: ${esc(text)}`)
    lines.push(...(markdown ? notes.map(note => `- ${note}`) : notes))
  }

  if (wanted.has("members")) {
    heading("各自の金額")
    const orderHeader = `注文（${priceMode}）`
    if (settled) {
      const rows = record.members.map(m => [
        esc(m.name),
        yen(m.orderSubtotal),
        m.amount === null ? "-" : yen(m.amount),
        paidLabel(m),
      ])
      rows.push([
        "合計",
        yen(record.members.reduce((sum, m) => sum + m.orderSubtotal, 0)),
        yen(record.members.reduce((sum, m) => sum + (m.amount ?? 0), 0)),
        "",
      ])
      lines.push(
        ...table(
          [
            { header: "名前" },
            { header: orderHeader, right: true },
            { header: "負担額", right: true },
            { header: "状態" },
          ],
          rows,
        ),
      )
    } else {
      const rows = record.members.map(m => [esc(m.name), yen(m.orderSubtotal)])
      rows.push(["合計", yen(record.members.reduce((sum, m) => sum + m.orderSubtotal, 0))])
      lines.push(...table([{ header: "名前" }, { header: orderHeader, right: true }], rows))
      lines.push("", "負担額は、精算すると決まります。")
    }
  }

  if (wanted.has("transfers") && record.transfers.length) {
    heading("送金")
    lines.push(
      ...table(
        [
          { header: "払う人" },
          { header: "受け取る人" },
          { header: "金額", right: true },
          { header: "状態" },
        ],
        record.transfers.map(t => [
          esc(t.from),
          esc(t.to),
          yen(t.amount),
          t.isPaid ? "支払い済み" : "未払い",
        ]),
      ),
    )
  }

  if (wanted.has("orders_by_member")) {
    heading(`注文（人ごと・${priceMode}）`)
    const orderRows = (member: ExportRecord["members"][number]) =>
      member.orders.map(o => [
        esc(itemLabel(o.itemName, o.sharedWith)),
        String(o.quantity),
        yen(o.amount),
      ])
    const allRows = record.members.flatMap(orderRows)
    record.members.forEach((member, index) => {
      if (index > 0) lines.push("")
      lines.push(
        markdown
          ? `### ${esc(member.name)}（小計 ${yen(member.orderSubtotal)}）`
          : `${esc(member.name)}  小計 ${yen(member.orderSubtotal)}`,
      )
      if (markdown) lines.push("")
      if (!member.orders.length) {
        lines.push(markdown ? "注文なし" : "  注文なし")
        return
      }
      lines.push(
        ...table(
          [{ header: "品名" }, { header: "数", right: true }, { header: "金額", right: true }],
          orderRows(member),
          "  ",
          allRows,
        ),
      )
    })
  }

  if (wanted.has("orders_by_item")) {
    heading(`注文（品ごと・${priceMode}）`)
    if (!record.items.length) lines.push("注文なし")
    else {
      const rows = record.items.map(item => [
        esc(itemLabel(item.itemName)),
        item.unitPrice === null ? "-" : yen(item.unitPrice),
        String(item.quantity),
        yen(item.amount),
      ])
      rows.push([
        "合計",
        "",
        String(record.items.reduce((sum, item) => sum + item.quantity, 0)),
        yen(record.items.reduce((sum, item) => sum + item.amount, 0)),
      ])
      lines.push(
        ...table(
          [
            { header: "品名" },
            { header: "単価", right: true },
            { header: "数", right: true },
            { header: "金額", right: true },
          ],
          rows,
        ),
      )
    }
  }

  return lines.join("\n")
}
