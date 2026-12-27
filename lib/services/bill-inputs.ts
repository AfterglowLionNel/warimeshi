import "server-only"
import { and, count, eq, isNull, sum } from "drizzle-orm"
import type { TableReader } from "@/lib/db/table-read"
import { orders, tableMembers } from "@/lib/db/schema"

export async function participantCount(db: TableReader, tableId: string) {
  const [row] = await db
    .select({ size: count() })
    .from(tableMembers)
    .where(eq(tableMembers.tableId, tableId))
  return row.size
}

// Read within the table lock on writes. A member without orders pays the same fees.
export async function billInputs(db: TableReader, tableId: string) {
  const [row] = await db
    .select({ subtotal: sum(orders.lineTotal) })
    .from(orders)
    .where(and(eq(orders.tableId, tableId), isNull(orders.deletedAt)))
  return {
    orderSubtotal: Number(row.subtotal ?? 0),
    memberCount: await participantCount(db, tableId),
  }
}
