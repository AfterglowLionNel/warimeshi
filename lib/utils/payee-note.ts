// 受け取り先（幹事が自由に書く文字列）を画面に出すときの扱い。
// 押せるリンクにするのは PayPay の公式ドメインの https だけ。ほかの URL は文字のまま出す。

const LINK_HOSTS = new Set(["pay.paypay.ne.jp", "qr.paypay.ne.jp"])

export type PayeeNotePart = { text: string; href?: string }

export function payeeNoteParts(note: string | null | undefined): PayeeNotePart[] {
  const value = note?.trim()
  if (!value) return []
  const parts: PayeeNotePart[] = []
  let last = 0
  for (const match of value.matchAll(/https:\/\/[^\s<>"'（）()、。]+/g)) {
    const raw = match[0]
    let href: string | undefined
    try {
      const url = new URL(raw)
      if (
        url.protocol === "https:" &&
        LINK_HOSTS.has(url.hostname) &&
        !url.username &&
        !url.password
      )
        href = url.toString()
    } catch {
      /* URL として読めないものは文字のまま */
    }
    if (!href) continue
    if (match.index > last) parts.push({ text: value.slice(last, match.index) })
    parts.push({ text: raw, href })
    last = match.index + raw.length
  }
  if (last < value.length) parts.push({ text: value.slice(last) })
  return parts
}
