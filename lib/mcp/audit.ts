import "server-only"
import { lt } from "drizzle-orm"
import { db } from "@/lib/db"
import { mcpAuditLog } from "@/lib/db/schema"
import type { Actor } from "@/lib/oauth/server"

const RETENTION_DAYS = Number(process.env.MCP_AUDIT_RETENTION_DAYS || 90)

// 品名・金額・名前は残さない。記録に失敗しても操作は止めない（ログに種類だけ出す）。
export async function audit(
  actor: Actor,
  tool: string,
  outcome: string,
  tableId?: string | null,
  affected?: string[],
) {
  try {
    await db.insert(mcpAuditLog).values({
      userId: actor.userId,
      grantId: actor.grantId,
      clientId: actor.clientId.slice(0, 300),
      tool,
      tableId: tableId ?? null,
      outcome: outcome.slice(0, 60),
      affected: affected?.slice(0, 100) ?? null,
    })
    if (Math.random() < 0.02)
      await db
        .delete(mcpAuditLog)
        .where(lt(mcpAuditLog.createdAt, new Date(Date.now() - RETENTION_DAYS * 86400000)))
  } catch (error) {
    console.error("MCP audit failed", {
      type: error instanceof Error ? error.name : "UnknownError",
    })
  }
}
