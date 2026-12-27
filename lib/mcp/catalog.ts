import { createMcpHandler, InMemoryServerEventBus } from "@modelcontextprotocol/server"
import type { Actor } from "@/lib/oauth/server"
import { compatibleCall } from "./compatibility"
import { createWarimeshiServer, CATALOG_VERSION } from "./server"
import { ORDER_PAD_URI } from "./tools/order-pad"

// A new worker starts with an empty map. A client reconnecting after a deploy
// gets an invalidation, but reconnects on the same release don't loop. The
// cache is only a hint and contains no bearer, order, or customer information.
const notified = new Map<string, string>()
const subscribers = new Map<string, number>()
const lifetime = 5 * 60_000
let open = 0

function needsRefresh(key: string) {
  if (notified.get(key) === CATALOG_VERSION) return false
  if (notified.size >= 2048) notified.delete(notified.keys().next().value!)
  notified.set(key, CATALOG_VERSION)
  return true
}

function reserve(userId: string) {
  const count = subscribers.get(userId) ?? 0
  if (count >= 4 || open >= 96) return null
  subscribers.set(userId, count + 1)
  open++
  let released = false
  return () => {
    if (released) return
    released = true
    open--
    const left = (subscribers.get(userId) ?? 1) - 1
    if (left) subscribers.set(userId, left)
    else subscribers.delete(userId)
  }
}

function full() {
  return Response.json(
    {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32000, message: "接続が多いため、しばらくしてからお試しください。" },
    },
    { status: 429, headers: { "Retry-After": "30" } },
  )
}

export async function serveMcp(request: Request, actor: Actor, body: unknown, resource: URL) {
  const listen =
    typeof body === "object" &&
    body !== null &&
    "method" in body &&
    body.method === "subscriptions/listen"
  const release = listen ? reserve(actor.userId) : undefined
  if (listen && !release) return full()
  const bus = new InMemoryServerEventBus()
  let expiry: ReturnType<typeof setTimeout> | undefined
  const handler = createMcpHandler(() => createWarimeshiServer(actor), {
    responseMode: "auto",
    legacy: "stateless",
    maxRequestBodySize: 262_144,
    bus: {
      publish: event => bus.publish(event),
      subscribe(listener) {
        const off = bus.subscribe(listener)
        return () => {
          off()
          clearTimeout(expiry)
          release?.()
        }
      },
    },
    onerror: error => console.error("MCP request failed", { type: error.name }),
  })
  try {
    const response = await handler.fetch(request, {
      parsedBody: compatibleCall(body),
      authInfo: {
        token: "[redacted]",
        clientId: actor.clientId,
        scopes: actor.scopes,
        resource,
        extra: { userId: actor.userId, grantId: actor.grantId },
      },
    })
    // The SDK sends the acknowledgement first, then filters each notification
    // by the subscription and that grant's actual server capabilities.
    if (listen && bus.listenerCount) {
      const notifications = (body as { params?: { notifications?: Record<string, unknown> } })
        .params?.notifications
      const grant = actor.grantId
      if (notifications?.toolsListChanged && needsRefresh(grant + ":tools"))
        handler.notify.toolsChanged()
      if (actor.scopes.includes("bills.write")) {
        if (notifications?.resourcesListChanged && needsRefresh(grant + ":resources"))
          handler.notify.resourcesChanged()
        if (notifications?.resourceSubscriptions && needsRefresh(grant + ":pad"))
          handler.notify.resourceUpdated(ORDER_PAD_URI)
      }
      expiry = setTimeout(() => void handler.close(), lifetime)
    }
    return response
  } finally {
    // Do not tear down a live subscription with the request that opened it.
    if (!expiry) {
      release?.()
      await handler.close()
    }
  }
}

// A 2025 client may explicitly ask for a standalone SSE channel. It carries
// catalog invalidations only, never bill data or operations on the user's behalf.
export function legacyNotifications(signal: AbortSignal, actor: Actor) {
  const release = reserve(actor.userId)
  if (!release) return full()
  const encoder = new TextEncoder()
  let finish: () => void
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string) => controller.enqueue(encoder.encode(text + "\n\n"))
      const heartbeat = setInterval(() => write(": keepalive"), 15000)
      const expiry = setTimeout(() => close(), lifetime)
      function close() {
        finish()
        controller.close()
      }
      finish = () => {
        clearTimeout(expiry)
        clearInterval(heartbeat)
        signal.removeEventListener("abort", close)
        release()
      }
      if (signal.aborted) return close()
      signal.addEventListener("abort", close, { once: true })
      write("retry: 5000\n: catalog")
      if (needsRefresh(actor.grantId + ":legacy")) {
        write('event: message\ndata: {"jsonrpc":"2.0","method":"notifications/tools/list_changed"}')
        if (actor.scopes.includes("bills.write")) {
          write(
            'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/resources/list_changed"}',
          )
        }
      }
    },
    cancel() {
      finish()
    },
  })
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } })
}
