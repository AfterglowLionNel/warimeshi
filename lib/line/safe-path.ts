// LIFF から移ってよい、サイトの中の行き先かを確かめる。画面（ブラウザー）からも使うので server-only にしない。
// 文字列の先頭を見るだけだと、タブや改行を挟んだ値をブラウザーが取り除いて別のサイトへ移るため、URL として解釈して確かめる。

const BASE = "https://site.invalid"

export function safeSitePath(value: string | null | undefined): string | null {
  if (!value || value.length > 300 || !value.startsWith("/")) return null
  let url: URL
  try {
    url = new URL(value, BASE)
  } catch {
    return null
  }
  if (url.origin !== BASE || url.pathname.startsWith("//")) return null
  return `${url.pathname}${url.search}${url.hash}`
}
