import "server-only"
import { and, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { tableMembers, tables } from "@/lib/db/schema"

type Reader = Pick<typeof db, "select">

export async function menuAccess(tableId: string, userId: string, reader: Reader = db) {
  const [row] = await reader
    .select({ table: tables })
    .from(tables)
    .innerJoin(
      tableMembers,
      and(eq(tableMembers.tableId, tables.id), eq(tableMembers.userId, userId)),
    )
    .where(eq(tables.id, tableId))
  return row?.table && !row.table.isArchived ? row.table : null
}
