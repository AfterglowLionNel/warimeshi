import { readFile } from "node:fs/promises"
import { PGlite } from "@electric-sql/pglite"
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite"
import * as schema from "@/lib/db/schema"

export type TestDatabase = PgliteDatabase<typeof schema>

/** 一覧（_journal.json）にあるマイグレーションを順に全部当てた、空の PostgreSQL を作る。 */
export async function createTestDatabase(): Promise<{ pg: PGlite; database: TestDatabase }> {
  const pg = new PGlite()
  const journal = JSON.parse(await readFile("lib/db/migrations/meta/_journal.json", "utf8")) as {
    entries: { idx: number; tag: string }[]
  }
  for (const entry of [...journal.entries].sort((a, b) => a.idx - b.idx)) {
    await pg.exec(
      "BEGIN;\n" + (await readFile(`lib/db/migrations/${entry.tag}.sql`, "utf8")) + "\nCOMMIT;",
    )
  }
  return { pg, database: drizzle(pg, { schema }) }
}

export function apiRequest(method: string, body?: unknown, query = "") {
  return new Request(`http://localhost/api${query}`, {
    method,
    headers: { Origin: "http://localhost", "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}
