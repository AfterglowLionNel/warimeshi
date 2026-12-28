import "server-only"
import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { tables, users } from "@/lib/db/schema"
import { tableEvents, type TableEventType } from "@/lib/events/table-events"

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

// All mutations that affect a settlement use the parent row as their lock.
// Publish only after commit so subscribers never read an intermediate state.
class RejectedWrite extends Error {
  constructor(readonly response: NextResponse) {
    super("Rejected write")
  }
}

// emit: false is for read-only previews that must see the same locked state as a write.
export async function tableWrite(
  tableId: string,
  event: TableEventType,
  action: (tx: Transaction) => Promise<NextResponse>,
  userId?: string,
  options: { emit?: boolean } = {},
) {
  let response: NextResponse
  try {
    response = await db.transaction(async tx => {
      // Same lock order as guest migration: identity, then parent table.
      if (userId) {
        const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("share")
        if (
          !user ||
          (user.isGuestUser && user.guestTokenExpiresAt && user.guestTokenExpiresAt <= new Date())
        ) {
          return NextResponse.json(
            { error: "ログイン状態が変わりました。再読み込みしてください" },
            { status: 401 },
          )
        }
      }
      const [table] = await tx
        .select({ isArchived: tables.isArchived })
        .from(tables)
        .where(eq(tables.id, tableId))
        .for("update")
      if (!table) return NextResponse.json({ error: "会計が見つかりません" }, { status: 404 })
      if (table.isArchived)
        return NextResponse.json({ error: "アーカイブ済みの会計は編集できません" }, { status: 403 })
      const result = await action(tx)
      if (!result.ok) throw new RejectedWrite(result)
      return result
    })
  } catch (error) {
    if (error instanceof RejectedWrite) return error.response
    // Database errors can contain SQL parameters. Do not log orders or tokens.
    console.error("Table write failed", {
      operation: event,
      type: error instanceof Error ? error.name : "UnknownError",
    })
    return NextResponse.json(
      { error: "保存を確認できません。通信が戻ってから再試行してください。" },
      { status: 503 },
    )
  }
  if (response.ok && options.emit !== false) tableEvents.emitTableEvent(tableId, event, {})
  return response
}
