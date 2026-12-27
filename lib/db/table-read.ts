import "server-only"
import { db } from "@/lib/db"

export type TableReader = Pick<typeof db, "select">

// Membership, prices, saved settings and transfers must all describe the same instant.
export function tableRead<T>(read: (tx: TableReader) => Promise<T>) {
  return db.transaction(read, { isolationLevel: "repeatable read", accessMode: "read only" })
}
