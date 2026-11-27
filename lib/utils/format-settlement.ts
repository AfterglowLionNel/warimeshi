export interface SettlementEntry {
  memberName: string
  amount: number
  isPaid: boolean
}

export interface SettlementBreakdownItem {
  itemName: string
  quantity: number
  amount: number
}

export interface SettlementBreakdownMember {
  memberName: string
  totalAmount: number
  items: SettlementBreakdownItem[]
}

export interface SettlementMemberSummary {
  memberName: string
  amount: number
  isPayer: boolean
}

interface SettlementFormatOptions {
  bill?: import("./billing").Bill | null
  totalAmount?: number
  eventDate?: string | null
  payerName?: string | null
  adjustmentSummary?: string | null
  memberSummaries?: SettlementMemberSummary[]
  breakdowns?: SettlementBreakdownMember[]
  // 受け取り先（PayPay の ID や振込先）と、あとから見返せる記録ページのリンク。
  payeeNote?: string | null
  recordUrl?: string | null
}

/** 内訳の小計は注文の金額そのまま。税抜の会計とお通しのある会計では、各自の金額と合わない理由を見出しに書く。 */
export function breakdownHeading(bill?: import("./billing").Bill | null) {
  const notes = [bill?.taxMode === "excluded" ? "税抜" : null, bill && bill.coverCount > 0 ? "お通しは別" : null].filter(Boolean)
  return notes.length ? `食べた内訳（${notes.join("・")}）` : "食べた内訳"
}

function formatYen(amount: number) {
  return `¥${amount.toLocaleString("ja-JP")}`
}

export function formatEventDate(value?: string | null) {
  if (!value) return null

  const normalized = value.split("T")[0]
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized)
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(value)

  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).format(date)
}

export function formatSettlement(
  tableName: string,
  perPerson: number,
  entries: SettlementEntry[],
  options: SettlementFormatOptions = {},
): string {
  const lines: string[] = []
  const eventDate = formatEventDate(options.eventDate)

  lines.push(`【${tableName}】割り勘結果`)
  if (eventDate) {
    lines.push(`日付: ${eventDate}`)
  }
  if (options.totalAmount !== undefined) {
    lines.push(`合計: ${formatYen(options.totalAmount)}`)
  } else {
    lines.push(`1人あたり: ${formatYen(perPerson)}`)
  }
  if (options.payerName) {
    lines.push(`会計する人: ${options.payerName}`)
  }
  if (options.bill) {
    const bill = options.bill
    lines.push(`注文小計（${bill.taxMode === "excluded" ? "税抜" : "税込"}）: ${formatYen(bill.orderSubtotal)}`)
    if (bill.coverCount > 0) lines.push(`お通し ${bill.coverCount}人 × ${formatYen(bill.coverUnitPrice)}: ${formatYen(bill.coverSubtotal)}`)
    if (bill.taxMode === "excluded") lines.push(`消費税 ${bill.taxRate}％: ${formatYen(bill.taxAmount)}`)
  }
  lines.push("")

  if (options.memberSummaries?.length) {
    lines.push("各自の金額")
    for (const member of options.memberSummaries) {
      const suffix = member.isPayer ? "（会計する人）" : ""
      lines.push(`・${member.memberName}${suffix}: ${formatYen(member.amount)}`)
    }
    lines.push("")
  }

  lines.push("支払い")
  if (entries.length === 0) {
    lines.push("支払いなし")
  } else {
    for (const entry of entries) {
      const status = entry.isPaid ? "✓" : "☐"
      const toPayer = options.payerName ? ` → ${options.payerName}` : ""
      lines.push(`${status} ${entry.memberName}${toPayer}: ${formatYen(entry.amount)}`)
    }
  }

  if (options.payeeNote?.trim()) {
    lines.push("")
    lines.push(`受け取り先: ${options.payeeNote.trim()}`)
  }

  if (options.adjustmentSummary) {
    lines.push("")
    lines.push("調整")
    lines.push(`・${options.adjustmentSummary}`)
  }

  if (options.breakdowns?.length) {
    lines.push("")
    lines.push(breakdownHeading(options.bill))
    for (const member of options.breakdowns) {
      lines.push("")
      lines.push(`${member.memberName} 小計 ${formatYen(member.totalAmount)}`)
      if (member.items.length === 0) {
        lines.push("・注文なし")
      } else {
        for (const item of member.items) {
          const quantity = item.quantity > 1 ? ` x${item.quantity}` : ""
          lines.push(`・${item.itemName}${quantity} ${formatYen(item.amount)}`)
        }
      }
    }
  }

  if (options.recordUrl) {
    lines.push("")
    lines.push(`注文と金額の記録: ${options.recordUrl}`)
  }

  lines.push("")
  lines.push("warimeshiで計算しました")

  return lines.join("\n")
}

/** LINE で送る短い文面。各自の金額と受け取り先だけを書き、内訳は記録ページのリンクに任せる。 */
export function formatSettlementSummary(
  tableName: string,
  options: Pick<SettlementFormatOptions, "totalAmount" | "eventDate" | "payerName" | "memberSummaries" | "payeeNote" | "recordUrl" | "adjustmentSummary">,
): string {
  const lines: string[] = [`【${tableName}】割り勘`]
  const eventDate = formatEventDate(options.eventDate)
  if (eventDate) lines.push(eventDate)
  if (options.totalAmount !== undefined) lines.push(`合計 ${formatYen(options.totalAmount)}`)
  lines.push("")
  for (const member of options.memberSummaries ?? []) {
    lines.push(`${member.memberName} ${formatYen(member.amount)}${member.isPayer ? "（会計した人）" : ""}`)
  }
  if (options.payerName) {
    lines.push("")
    lines.push(`${options.payerName} さんに送ってください`)
  }
  if (options.payeeNote?.trim()) lines.push(`受け取り先: ${options.payeeNote.trim()}`)
  if (options.adjustmentSummary) lines.push(`調整: ${options.adjustmentSummary}`)
  if (options.recordUrl) {
    lines.push("")
    lines.push(`注文の内訳はこちら`)
    lines.push(options.recordUrl)
  }
  return lines.join("\n")
}
