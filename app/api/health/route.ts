import { sql } from "drizzle-orm"
import { db } from "@/lib/db"

export const dynamic = "force-dynamic"
export const revalidate = 0

const headers = {
  "Cache-Control": "no-store, max-age=0, must-revalidate",
  "Content-Type": "text/plain; charset=utf-8",
}

const timeoutMs = 2000
let pending: Promise<boolean> | undefined

async function probe() {
  try {
    await db.execute(sql`select 1 as health`)
    return true
  } catch {
    return false
  }
}

function ready() {
  if (!pending) {
    // One outstanding query per worker. Keep the failed result only while a
    // timed-out query still holds or awaits a connection. Do not queue more.
    let timer: ReturnType<typeof setTimeout>
    const timeout = new Promise<false>(resolve => {
      timer = setTimeout(() => resolve(false), timeoutMs)
    })
    const query = probe().finally(() => {
      clearTimeout(timer)
      pending = undefined
    })
    pending = Promise.race([query, timeout])
  }
  return pending
}

export async function GET() {
  if (await ready()) return new Response("healthy\n", { status: 200, headers })
  return new Response("unhealthy\n", { status: 503, headers: { ...headers, "Retry-After": "2" } })
}
