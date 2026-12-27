import "server-only"

import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import * as schema from "./schema"

const connectionString = process.env.DATABASE_URL!
const configured = Number(process.env.DB_POOL_MAX)
const max = Number.isSafeInteger(configured) && configured > 0 ? configured : 10

// A route can be re-evaluated many times by Next. Keep one pool per worker, even across HMR.
// Never reuse a pool after switching database or changing its capacity.
function pool() {
  const common = { idle_timeout: 30, connect_timeout: 5 }
  return {
    connectionString,
    max,
    query: postgres(connectionString, {
      ...common,
      max,
      connection: { application_name: "warimeshi-web" },
    }),
    migration: postgres(connectionString, {
      ...common,
      max: 1,
      connection: { application_name: "warimeshi-migrate" },
    }),
  }
}

const worker = globalThis as typeof globalThis & { warimeshiPg?: ReturnType<typeof pool> }
const active = worker.warimeshiPg
const clients =
  active && active.connectionString === connectionString && active.max === max ? active : pool()
if (process.env.NODE_ENV !== "test") worker.warimeshiPg = clients

export const queryClient = clients.query
export const db = drizzle(queryClient, { schema })
export const migrationClient = clients.migration

export * from "./schema"
