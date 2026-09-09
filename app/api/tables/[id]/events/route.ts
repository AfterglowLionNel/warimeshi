import { z } from "zod"
import { requestUserId } from "@/lib/auth/request-user"
import { db } from "@/lib/db"
import { tableMembers, tables } from "@/lib/db/schema"
import { eq, and } from "drizzle-orm"
import { tableEvents } from "@/lib/events/table-events"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: tableId } = await params
  const userId = await requestUserId(request)

  if (!userId) {
    return new Response("Unauthorized", { status: 401 })
  }

  if (!z.string().uuid().safeParse(tableId).success) return new Response("Invalid ID", { status: 400 });

  // Verify membership
  const [member] = await db
    .select({ id: tableMembers.id })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
    .limit(1)

  const [table] = await db.select().from(tables).where(eq(tables.id, tableId)).limit(1)
  if (!member || !table || (table.isArchived && table.ownerUserId !== userId)) {
    return new Response("Forbidden", { status: 403 })
  }

  const encoder = new TextEncoder()
  let cleanup = () => {}
  const stream = new ReadableStream({
    start(controller) {
      let closed = false
      const stop = () => { if (closed) return; closed = true; cleanup(); try { controller.close() } catch { /* Already cancelled. */ } }
      const send = (text: string) => { if (!closed) { try { controller.enqueue(encoder.encode(text)) } catch { stop() } } }
      const permitted = async () => {
        const [current] = await db.select({ ownerId: tables.ownerUserId, archived: tables.isArchived }).from(tables).innerJoin(tableMembers, eq(tableMembers.tableId, tables.id)).where(and(eq(tables.id, tableId), eq(tableMembers.userId, userId))).limit(1)
        return current && (!current.archived || current.ownerId === userId)
      }
      const unsubscribe = tableEvents.subscribeToTable(tableId, event => {
        void permitted().then(ok => { if (!ok) stop(); else send(`data: ${JSON.stringify(event)}\n\n`) }).catch(stop)
      })
      const ping = setInterval(() => { void permitted().then(ok => { if (!ok) stop(); else send(": ping\n\n") }).catch(stop) }, 30000)
      const expiry = setTimeout(stop, 300000) // Reconnect through authentication at least every five minutes.
      cleanup = () => { unsubscribe(); clearInterval(ping); clearTimeout(expiry); request.signal.removeEventListener("abort", stop) }
      request.signal.addEventListener("abort", stop, { once: true })
      if (request.signal.aborted) stop()
      else send(`data: ${JSON.stringify({ type: "connected", tableId, timestamp: Date.now() })}\n\n`)
    },
    cancel() { cleanup() },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "private, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}
