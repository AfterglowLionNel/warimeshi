import "server-only"
import { createHash } from "node:crypto"
import type { McpServer } from "@modelcontextprotocol/server"
import type { Scope } from "@/lib/oauth/config"
import type { Actor } from "@/lib/oauth/server"
import { audit } from "../audit"

// ツールの共通部品。結果の形、サービスの返事の読み取り、監査ログ。

type ToolContent =
  { type: "text"; text: string } | { type: "image"; data: string; mimeType: string }

export type ToolResult = {
  content: ToolContent[]
  structuredContent?: Record<string, unknown>
  isError?: boolean
  _meta?: Record<string, unknown>
}

export type RunTool = (
  tool: string,
  tableId: string | null,
  fn: () => Promise<ToolResult>,
) => Promise<ToolResult>
export type ToolContext = { server: McpServer; actor: Actor; run: RunTool }

export const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const

export function ok(data: Record<string, unknown>, summary?: string): ToolResult {
  return {
    content: [{ type: "text", text: (summary ? summary + "\n" : "") + JSON.stringify(data) }],
    structuredContent: data,
  }
}

export function fail(
  message: string,
  code: string,
  extra: Record<string, unknown> = {},
): ToolResult {
  return {
    content: [{ type: "text", text: message }],
    structuredContent: { error: message, code, ...extra },
    isError: true,
  }
}

export async function read(res: Response) {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  return { status: res.status, ok: res.ok, data }
}

export function serviceFail(r: { status: number; data: Record<string, unknown> }) {
  const code =
    typeof r.data.code === "string"
      ? r.data.code
      : r.status === 403
        ? "forbidden"
        : r.status === 404
          ? "not_found"
          : r.status === 409
            ? "conflict"
            : r.status === 401
              ? "unauthorized"
              : "invalid"
  const message = typeof r.data.error === "string" ? r.data.error : "処理できませんでした。"
  return fail(message, code)
}

// 同じ入力の再送が同じ requestId になるようにする（create_bill と同じ作り方）。
export function requestIdFromKey(grantId: string, kind: string, key: string) {
  const h = createHash("sha256").update(`${grantId}:${kind}:${key}`).digest("hex")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}

export function has(actor: Actor, scope: Scope) {
  return actor.scopes.includes(scope)
}

// 監査ログを残しながら例外を利用者向けの文に変える。
export function auditedRun(actor: Actor): RunTool {
  return async (tool: string, tableId: string | null, fn: () => Promise<ToolResult>) => {
    try {
      const result = await fn()
      await audit(
        actor,
        tool,
        result.isError ? String(result.structuredContent?.code ?? "error") : "ok",
        tableId,
      )
      return result
    } catch (error) {
      console.error("MCP tool failed", {
        tool,
        type: error instanceof Error ? error.name : "UnknownError",
      })
      await audit(actor, tool, "exception", tableId)
      return fail("処理中に問題が起きました。少し待ってからやり直してください。", "internal")
    }
  }
}
