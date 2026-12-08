import "server-only"
import { createHash, randomBytes } from "node:crypto"

// AI アプリとの連携の設定。発行者や MCP の URL は環境変数から作り、要求の Host ヘッダーは使わない。

export const MCP_PATH = "/api/mcp"
export const SCOPES = ["bills.read", "bills.write", "settlement.write"] as const
export type Scope = typeof SCOPES[number]

export const ACCESS_TOKEN_TTL_SEC = 60 * 60
export const REFRESH_TOKEN_TTL_SEC = 60 * 24 * 60 * 60
export const AUTH_CODE_TTL_SEC = 60
export const AUTH_REQUEST_TTL_SEC = 10 * 60

export const SCOPE_LABELS: Record<Scope, string> = {
  "bills.read": "参加している会計・参加者・注文・精算の状態を読む、内容を表にして書き出す",
  "bills.write": "会計の作成（ほかの参加者を幹事にする指定を含む）と会計名・日付の変更、幹事の交代、会計の削除、参加の締め切り、アーカイブ、参加者の追加・名前の変更・削除、メニューの保存と修正、注文の追加・変更・削除（ほかの参加者の分を含む）、税とお通し・受け取り先の設定、会計の記録の共有、タクシーの割り勘の保存",
  "settlement.write": "精算を確定する（幹事の会計だけ）、支払い済みの記録を付ける・外す",
}

export function mcpEnabled() {
  return process.env.MCP_ENABLED === "1"
}

export function siteOrigin() {
  const raw = process.env.AUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://warimeshi.com"
  return new URL(raw).origin
}

export function issuer() {
  return siteOrigin()
}

export function mcpResource() {
  return siteOrigin() + MCP_PATH
}

export function sameResource(value: string | null | undefined) {
  if (!value) return true
  try {
    const url = new URL(value)
    return url.origin === siteOrigin() && url.pathname.replace(/\/$/, "") === MCP_PATH && !url.search && !url.hash
  } catch { return false }
}

export function parseScopes(value: string | null | undefined): Scope[] | null {
  if (!value || !value.trim()) return [...SCOPES]
  const list = value.trim().split(/\s+/)
  if (list.some(s => !(SCOPES as readonly string[]).includes(s))) return null
  return [...new Set(list)] as Scope[]
}

// 使える利用者を限定する。どちらも未設定なら会員全員。
export function userAllowed(user: { id: string; email: string | null; isGuestUser: boolean }) {
  if (user.isGuestUser) return false
  const ids = (process.env.MCP_ALLOWED_USER_IDS || "").split(",").map(s => s.trim()).filter(Boolean)
  const emails = (process.env.MCP_ALLOWED_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean)
  if (!ids.length && !emails.length) return true
  return ids.includes(user.id) || (!!user.email && emails.includes(user.email.toLowerCase()))
}

export function randomToken() {
  return randomBytes(32).toString("base64url")
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

export function verifyPkce(verifier: string, challenge: string) {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false
  return createHash("sha256").update(verifier).digest("base64url") === challenge
}

export function isLoopback(uri: URL) {
  return uri.protocol === "http:" && (uri.hostname === "127.0.0.1" || uri.hostname === "localhost" || uri.hostname === "[::1]")
}

// 登録済みの redirect_uri と完全一致させる。loopback だけはポートの違いを許す（Claude Code や Inspector 用）。
export function redirectMatches(registered: string[], requested: string) {
  if (registered.includes(requested)) return true
  let req: URL
  try { req = new URL(requested) } catch { return false }
  if (!isLoopback(req)) return false
  return registered.some(value => {
    try {
      const reg = new URL(value)
      return isLoopback(reg) && reg.hostname === req.hostname && reg.pathname === req.pathname && reg.search === req.search
    } catch { return false }
  })
}

export function validRedirectUri(value: string) {
  try {
    const url = new URL(value)
    if (url.hash) return false
    return url.protocol === "https:" || isLoopback(url)
  } catch { return false }
}

export function oauthError(error: string, description: string, status = 400, extraHeaders: Record<string, string> = {}) {
  return Response.json({ error, error_description: description }, { status, headers: { "Cache-Control": "no-store", ...extraHeaders } })
}
