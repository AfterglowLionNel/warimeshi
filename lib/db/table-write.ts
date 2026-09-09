import "server-only"
import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { tables } from "@/lib/db/schema"
import { tableEvents, type TableEventType } from "@/lib/events/table-events"

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

// All mutations that affect a settlement use the parent row as their lock.
// Publish only after commit so subscribers never read an intermediate state.
export async function tableWrite(tableId: string, event: TableEventType, action: (tx: Transaction) => Promise<NextResponse>) {
  let response: NextResponse
  try { response = await db.transaction(async tx => {
    const [table] = await tx.select({ isArchived: tables.isArchived }).from(tables).where(eq(tables.id, tableId)).for("update")
    if (!table) return NextResponse.json({ error: "会計が見つかりません" }, { status: 404 })
    if (table.isArchived) return NextResponse.json({ error: "アーカイブ済みの会計は編集できません" }, { status: 403 })
    return action(tx)
  }) } catch (error) {
    // Database errors can contain SQL parameters. Do not log orders or tokens.
    console.error("Table write failed", { operation: event, type: error instanceof Error ? error.name : "UnknownError" })
    return NextResponse.json({ error: "保存を確認できません。通信が戻ってから再試行してください。" }, { status: 503 })
  }
  if (response.ok) tableEvents.emitTableEvent(tableId, event, {})
  return response
}
