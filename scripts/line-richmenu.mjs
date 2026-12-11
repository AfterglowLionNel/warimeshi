/* global fetch, URLSearchParams, AbortSignal, URL */
// LINE の下部メニュー（リッチメニュー）を登録して、全員の既定にする。前に登録した warimeshi のメニューは消す。
// 使い方: 下の環境変数を設定して node scripts/line-richmenu.mjs
// 必要: LINE_CHANNEL_ID、LINE_CHANNEL_SECRET、LINE_LIFF_ID。画像は assets/line/richmenu.png（scripts/line-richmenu-image.py で作る）。
import { readFile } from "node:fs/promises"

const api = process.env.LINE_API_BASE || "https://api.line.me"
const dataApi = process.env.LINE_DATA_API_BASE || process.env.LINE_API_BASE || "https://api-data.line.me"
const { LINE_CHANNEL_ID: id, LINE_CHANNEL_SECRET: secret, LINE_LIFF_ID: liffId } = process.env
if (!id || !secret || !liffId) throw new Error("LINE_CHANNEL_ID, LINE_CHANNEL_SECRET and LINE_LIFF_ID are required")

const tokenRes = await fetch(`${api}/oauth2/v3/token`, { method: "POST", body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }), signal: AbortSignal.timeout(10000) })
if (!tokenRes.ok) throw new Error(`token ${tokenRes.status}`)
const { access_token: token } = await tokenRes.json()
const auth = { Authorization: `Bearer ${token}` }

async function call(base, path, init = {}) {
  const res = await fetch(`${base}${path}`, { ...init, headers: { ...auth, ...init.headers }, signal: AbortSignal.timeout(20000) })
  const body = await res.text()
  if (!res.ok) throw new Error(`${path} ${res.status} ${body.slice(0, 300)}`)
  return body ? JSON.parse(body) : {}
}

// 2500×843 を 3列×2段に分ける。並びは画像（scripts/line-richmenu-image.py）と同じ。
const W = 2500, H = 843, cw = W / 3, ch = H / 2
const postback = (a, label) => ({ type: "postback", label, data: `a=${a}`, displayText: label })
const actions = [
  { type: "uri", label: "注文する", uri: `https://liff.line.me/${liffId}?to=${encodeURIComponent("@order")}` },
  postback("orders", "注文履歴"),
  postback("settle", "精算"),
  postback("invite", "招待する"),
  postback("switch", "テーブルの切り替え"),
  postback("more", "その他"),
]
const menu = {
  size: { width: W, height: H },
  selected: true,
  name: "warimeshi",
  chatBarText: "メニュー",
  areas: actions.map((action, i) => ({ bounds: { x: Math.round((i % 3) * cw), y: Math.round(Math.floor(i / 3) * ch), width: Math.round(cw), height: Math.round(ch) }, action })),
}

await call(api, "/v2/bot/richmenu/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(menu) })
const old = (await call(api, "/v2/bot/richmenu/list")).richmenus?.filter(m => m.name === "warimeshi") ?? []
const { richMenuId } = await call(api, "/v2/bot/richmenu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(menu) })
await call(dataApi, `/v2/bot/richmenu/${richMenuId}/content`, { method: "POST", headers: { "Content-Type": "image/png" }, body: await readFile(new URL("../assets/line/richmenu.png", import.meta.url)) })
await call(api, `/v2/bot/user/all/richmenu/${richMenuId}`, { method: "POST" })
for (const m of old) await call(api, `/v2/bot/richmenu/${m.richMenuId}`, { method: "DELETE" })
console.log(JSON.stringify({ richMenuId, replaced: old.length }))
