import { NextResponse } from "next/server"
import { verifyAccessToken } from "@/lib/oauth/server"
import { SCOPES, mcpResource, siteOrigin } from "@/lib/oauth/config"
import { CORS_HEADERS, disabled, preflight } from "@/lib/oauth/http"
import { legacyNotifications, serveMcp } from "@/lib/mcp/catalog"
import { rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit"
import { readJson } from "@/lib/security/read-json"

// AI アプリ（Claude・ChatGPT など）から warimeshi を操作する MCP のエンドポイント。
// Cookie やゲストのトークンは読まず、OAuth のアクセストークンだけで本人を決める。

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function challenge(status: 401 | 403, error?: string) {
  const metadata = siteOrigin() + "/.well-known/oauth-protected-resource/api/mcp"
  const parts = [`resource_metadata="${metadata}"`, `scope="${SCOPES.join(" ")}"`]
  if (error) parts.unshift(`error="${error}"`)
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      error: {
        code: -32001,
        message: status === 401 ? "warimeshi へのログインが必要です。" : "権限が足りません。",
      },
      id: null,
    },
    {
      status,
      headers: {
        ...CORS_HEADERS,
        "WWW-Authenticate": `Bearer ${parts.join(", ")}`,
        "Cache-Control": "no-store",
      },
    },
  )
}

// DNS リバインディング対策。Origin があるときは自サイト（開発中は loopback も）だけを許す。
function originAllowed(request: Request) {
  const origin = request.headers.get("origin")
  if (!origin) return true
  if (origin === siteOrigin()) return true
  try {
    const url = new URL(origin)
    if (
      process.env.NODE_ENV !== "production" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1")
    )
      return true
    const extra = (process.env.MCP_ALLOWED_ORIGINS || "")
      .split(",")
      .map(s => s.trim())
      .filter(Boolean)
    return extra.includes(url.origin)
  } catch {
    return false
  }
}

async function authenticated(request: Request) {
  const off = disabled()
  if (off) return off
  if (!originAllowed(request))
    return NextResponse.json({ error: "許可されていないサイトからの接続です" }, { status: 403 })
  const header = request.headers.get("authorization") || ""
  const token = header.match(/^Bearer\s+(.+)$/i)?.[1]?.trim()
  if (!token) return challenge(401)
  const actor = await verifyAccessToken(token)
  if (!actor) return challenge(401, "invalid_token")

  const limit = await rateLimit(`mcp:${actor.userId}`, { windowSec: 60, max: 120 })
  if (!limit.allowed)
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        error: { code: -32000, message: "操作が多すぎます。少し待ってからやり直してください。" },
        id: null,
      },
      { status: 429, headers: { ...CORS_HEADERS, ...rateLimitHeaders(limit) } },
    )

  let response: Response
  if (request.method === "GET") response = legacyNotifications(request.signal, actor)
  else {
    const body = await readJson(request, 262_144)
    if (body === null)
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          error: { code: -32700, message: "JSON の本文を読めませんでした。" },
          id: null,
        },
        { status: 400, headers: CORS_HEADERS },
      )
    response = await serveMcp(request, actor, body, new URL(mcpResource()))
  }
  const headers = new Headers(response.headers)
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v)
  headers.set("Cache-Control", "private, no-store, no-transform")
  if (headers.get("Content-Type")?.includes("text/event-stream"))
    headers.set("X-Accel-Buffering", "no")
  return new Response(response.body, { status: response.status, headers })
}

export const POST = authenticated

function unsupported() {
  return (
    disabled() ??
    new NextResponse("Method Not Allowed", {
      status: 405,
      headers: { ...CORS_HEADERS, Allow: "POST" },
    })
  )
}

// 2026-07-28 uses POST subscriptions/listen. GET is only for an explicit
// standalone 2025 event stream with a negotiated revision and OAuth bearer.
export function GET(request: Request) {
  const version = request.headers.get("MCP-Protocol-Version")
  if (
    (version !== "2025-06-18" && version !== "2025-11-25") ||
    !request.headers.get("Accept")?.includes("text/event-stream")
  )
    return unsupported()
  return authenticated(request)
}
export const DELETE = unsupported
export const OPTIONS = preflight
