import { db } from "@/lib/db"
import { tables, tableMembers } from "@/lib/db/schema"
import { eq, and } from "drizzle-orm"
import { tableEvents, type TableEvent } from "@/lib/events/table-events"
import { requestUserId } from "@/lib/auth/request-user"
import { canReadTable } from "@/lib/auth/table-policy"
import { rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit"
import { z } from "zod"

// 開いたままの接続は、30秒ごとと更新のたびに DB を読むので、同時に開ける数を抑える。
const MAX_PER_USER = 10
const MAX_TOTAL = 500
const open = new Map<string, number>()
let total = 0

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: tableId } = await params
  if (!z.string().uuid().safeParse(tableId).success)
    return new Response("Invalid id", { status: 400 })
  const userId = await requestUserId(request)
  if (!userId) return new Response("Unauthorized", { status: 401 })
  const limit = await rateLimit(`events:${userId}`, { windowSec: 60, max: 20 })
  if (!limit.allowed)
    return new Response("Too many connections", { status: 429, headers: rateLimitHeaders(limit) })
  const allowed = async () => {
    if ((await requestUserId(request)) !== userId) return false
    const [table] = await db.select().from(tables).where(eq(tables.id, tableId))
    const [member] = await db
      .select({ id: tableMembers.id })
      .from(tableMembers)
      .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
    return !!table && canReadTable(userId, table, !!member)
  }
  if (!(await allowed())) return new Response("Forbidden", { status: 403 })
  if ((open.get(userId) ?? 0) >= MAX_PER_USER || total >= MAX_TOTAL)
    return new Response("Too many connections", { status: 429, headers: { "Retry-After": "30" } })
  const encoder = new TextEncoder()
  let unsubscribe = () => {}
  let timer: ReturnType<typeof setInterval> | undefined
  let closed = false
  let busy = false
  let close = () => {}
  const cleanup = () => {
    if (closed) return
    closed = true
    total--
    const rest = (open.get(userId) ?? 1) - 1
    if (rest > 0) open.set(userId, rest)
    else open.delete(userId)
    unsubscribe()
    clearInterval(timer)
    request.signal.removeEventListener("abort", close)
  }
  const stream = new ReadableStream({
    start(controller) {
      total++
      open.set(userId, (open.get(userId) ?? 0) + 1)
      close = () => {
        if (!closed) {
          cleanup()
          controller.close()
        }
      }
      const send = async (event?: TableEvent) => {
        if (closed || busy) return
        busy = true
        try {
          if (!(await allowed())) {
            close()
            return
          }
          if (!closed)
            controller.enqueue(
              encoder.encode(event ? `data: ${JSON.stringify(event)}\n\n` : ": ping\n\n"),
            )
        } catch {
          close()
        } finally {
          busy = false
        }
      }
      unsubscribe = tableEvents.subscribeToTable(tableId, event => {
        void send(event)
      })
      timer = setInterval(() => {
        void send()
      }, 30000)
      request.signal.addEventListener("abort", close, { once: true })
      if (request.signal.aborted) {
        close()
        return
      }
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ type: "connected", tableId, timestamp: Date.now() })}\n\n`,
        ),
      )
    },
    cancel() {
      cleanup()
    },
  })
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}
