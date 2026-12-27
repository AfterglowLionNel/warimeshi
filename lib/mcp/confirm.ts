import "server-only"
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"

// プレビューと確定を結ぶ確認コード。サーバーは下書きを保存せず、HMAC で内容と会計の状態に結び付ける。
// 確定できるのは、プレビューで返したのと同じ入力・同じ会計の状態のときだけ。

const TTL_MS = 10 * 60 * 1000

function secret() {
  const value = process.env.MCP_CONFIRM_SECRET || process.env.AUTH_SECRET
  if (!value) throw new Error("MCP_CONFIRM_SECRET is required")
  return value
}

export function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("base64url")
}

function sign(parts: string[]) {
  return createHmac("sha256", secret()).update(parts.join("|")).digest("base64url").slice(0, 32)
}

export function issueConfirmCode(scope: {
  kind: string
  grantId: string
  tableId: string
  input: unknown
  state: string
}) {
  const nonce = randomBytes(9).toString("base64url")
  const expires = (Date.now() + TTL_MS).toString(36)
  const mac = sign([
    scope.kind,
    scope.grantId,
    scope.tableId,
    digest(scope.input),
    scope.state,
    nonce,
    expires,
  ])
  return `${nonce}.${expires}.${mac}`
}

export type ConfirmCheck =
  { ok: true; nonce: string } | { ok: false; reason: "malformed" | "expired" | "mismatch" }

export function checkConfirmCode(
  code: string,
  scope: { kind: string; grantId: string; tableId: string; input: unknown; state: string },
): ConfirmCheck {
  const [nonce, expires, mac] = code.split(".")
  if (!nonce || !expires || !mac || code.length > 100) return { ok: false, reason: "malformed" }
  if (parseInt(expires, 36) < Date.now()) return { ok: false, reason: "expired" }
  const expected = sign([
    scope.kind,
    scope.grantId,
    scope.tableId,
    digest(scope.input),
    scope.state,
    nonce,
    expires,
  ])
  const a = Buffer.from(mac),
    b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "mismatch" }
  return { ok: true, nonce }
}

// 同じ確認コードの再送が同じ requestId になり、既存の冪等の仕組みで 1 回分だけ保存されるようにする。
export function requestIdFromNonce(grantId: string, nonce: string) {
  const h = createHash("sha256")
    .update(grantId + ":" + nonce)
    .digest("hex")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

// 注文の画面（AI アプリの中に出す UI）用の合い札。open_order_pad が発行し、画面からの登録（submit_pad_orders）で確かめる。
// 画面を通さない呼び出しを防ぐためのもので、連携（grant）と会計に結び付ける。
const PAD_TTL_MS = 2 * 60 * 60 * 1000

export function issuePadToken(grantId: string, tableId: string) {
  const nonce = randomBytes(9).toString("base64url")
  const expires = (Date.now() + PAD_TTL_MS).toString(36)
  return `${nonce}.${expires}.${sign(["pad", grantId, tableId, nonce, expires])}`
}

export function checkPadToken(token: string, grantId: string, tableId: string): ConfirmCheck {
  const [nonce, expires, mac] = token.split(".")
  if (!nonce || !expires || !mac || token.length > 120) return { ok: false, reason: "malformed" }
  if (parseInt(expires, 36) < Date.now()) return { ok: false, reason: "expired" }
  const a = Buffer.from(mac),
    b = Buffer.from(sign(["pad", grantId, tableId, nonce, expires]))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "mismatch" }
  return { ok: true, nonce }
}
