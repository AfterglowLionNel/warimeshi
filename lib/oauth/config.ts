import "server-only"
import { createHash, randomBytes } from "node:crypto"

// AI アプリとの連携の設定。発行者や MCP の URL は環境変数から作り、要求の Host ヘッダーは使わない。

export const MCP_PATH = "/api/mcp"
export const SCOPES = ["bills.read", "bills.write", "settlement.write"] as const
export type Scope = (typeof SCOPES)[number]

export const ACCESS_TOKEN_TTL_SEC = 60 * 60
export const REFRESH_TOKEN_TTL_SEC = 60 * 24 * 60 * 60
export const AUTH_CODE_TTL_SEC = 60
export const AUTH_REQUEST_TTL_SEC = 10 * 60

export const SCOPE_LABELS: Record<Scope, string> = {
  "bills.read":
    "参加中の会計、参加者、メニュー、注文、精算、受け取り先、招待リンク、タクシー代を確認し、明細を書き出せます。",
  "bills.write":
    "会計の作成・変更・削除、幹事の交代、参加の締め切り、アーカイブ、参加者の追加・変更・削除ができます。メニューや他の人の分を含む注文の登録・変更・削除、税・お通し・チャージ・受け取り先の設定、記録の共有、タクシー代の保存も含みます。",
  "settlement.write":
    "幹事の会計で精算を確定できます。支払い済みの記録を付けたり取り消したりできます。",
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
    return (
      url.origin === siteOrigin() &&
      url.pathname.replace(/\/$/, "") === MCP_PATH &&
      !url.search &&
      !url.hash
    )
  } catch {
    return false
  }
}

export function parseScopes(value: string | null | undefined): Scope[] | null {
  if (!value || !value.trim()) return [...SCOPES]
  // offline_access requests refresh capability, never a read or write permission.
  const list = value
    .trim()
    .split(/\s+/)
    .filter(s => s !== "offline_access")
  if (!list.length || list.some(s => !(SCOPES as readonly string[]).includes(s))) return null
  return [...new Set(list)] as Scope[]
}

// 使える利用者を限定する。どちらも未設定なら会員全員。
export function userAllowed(user: { id: string; email: string | null; isGuestUser: boolean }) {
  if (user.isGuestUser) return false
  const ids = (process.env.MCP_ALLOWED_USER_IDS || "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean)
  const emails = (process.env.MCP_ALLOWED_EMAILS || "")
    .split(",")
    .map(s => s.trim().toLowerCase())
    .filter(Boolean)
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
  return (
    uri.protocol === "http:" &&
    (uri.hostname === "127.0.0.1" || uri.hostname === "localhost" || uri.hostname === "[::1]")
  )
}

// 登録済みの redirect_uri と完全一致させる。loopback だけはポートの違いを許す（Claude Code や Inspector 用）。
export function redirectMatches(registered: string[], requested: string) {
  if (registered.includes(requested)) return true
  let req: URL
  try {
    req = new URL(requested)
  } catch {
    return false
  }
  if (!isLoopback(req)) return false
  return registered.some(value => {
    try {
      const reg = new URL(value)
      return (
        isLoopback(reg) &&
        reg.hostname === req.hostname &&
        reg.pathname === req.pathname &&
        reg.search === req.search
      )
    } catch {
      return false
    }
  })
}

export function validRedirectUri(value: string) {
  try {
    const url = new URL(value)
    if (url.hash) return false
    return url.protocol === "https:" || isLoopback(url)
  } catch {
    return false
  }
}

export function oauthError(
  error: string,
  description: string,
  status = 400,
  extraHeaders: Record<string, string> = {},
) {
  return Response.json(
    { error, error_description: description },
    { status, headers: { "Cache-Control": "no-store", ...extraHeaders } },
  )
}
