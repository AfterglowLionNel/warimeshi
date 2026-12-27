import "server-only"
import { db } from "@/lib/db"
import { mcpAuditLog } from "@/lib/db/schema"

// LINE での操作の記録。MCP と同じ表に、client_id = 'line' で残す（品名・金額・名前は残さない）。
// LINE で使った会計は、AI アプリの list_bills でも先頭に出る。
export async function lineAudit(
  userId: string | null,
  action: string,
  outcome: string,
  tableId?: string | null,
) {
  try {
    await db.insert(mcpAuditLog).values({
      userId,
      grantId: null,
      clientId: "line",
      tool: `line:${action}`.slice(0, 60),
      tableId: tableId ?? null,
      outcome: outcome.slice(0, 60),
    })
  } catch (error) {
    console.error("LINE audit failed", {
      type: error instanceof Error ? error.name : "UnknownError",
    })
  }
}
