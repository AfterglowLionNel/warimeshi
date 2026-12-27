import "server-only"
import { NextResponse } from "next/server"
import { readText } from "@/lib/security/read-json"
import { mcpEnabled } from "./config"

// OAuth と MCP の公開エンドポイントの共通処理。機能フラグが無効なら存在しない扱いにする。

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
  "Access-Control-Max-Age": "600",
}

export function disabled() {
  return mcpEnabled() ? null : new NextResponse("Not Found", { status: 404 })
}

export function preflight() {
  return disabled() ?? new NextResponse(null, { status: 204, headers: CORS_HEADERS })
}

export function json(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
) {
  return NextResponse.json(body, {
    status: init.status ?? 200,
    headers: { "Cache-Control": "no-store", ...CORS_HEADERS, ...(init.headers ?? {}) },
  })
}

export async function readForm(
  request: Request,
  maxBytes = 16_384,
): Promise<URLSearchParams | null> {
  const type = request.headers.get("content-type") || ""
  const text = await readText(request, maxBytes)
  if (text === null) return null
  if (type.includes("application/x-www-form-urlencoded")) return new URLSearchParams(text)
  if (type.includes("application/json")) {
    try {
      const body = JSON.parse(text) as Record<string, unknown>
      return new URLSearchParams(
        Object.entries(body).filter(([, v]) => typeof v === "string") as [string, string][],
      )
    } catch {
      return null
    }
  }
  return null
}
