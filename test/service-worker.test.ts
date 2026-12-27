import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import { describe, expect, it } from "vitest"

type WorkerEvent = {
  request?: unknown
  respondWith?: (value: Promise<Response>) => void
  waitUntil: (value: Promise<unknown>) => void
}
function worker() {
  const listeners = new Map<string, (event: WorkerEvent) => void>()
  const deleted: string[] = []
  const cached = new Response("offline fallback", { headers: { "Content-Type": "text/html" } })
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL,
    Response,
    self: {
      location: { origin: "https://test.invalid" },
      addEventListener: (name: string, fn: (e: WorkerEvent) => void) => listeners.set(name, fn),
      skipWaiting() {},
      clients: { claim() {} },
    },
    caches: {
      match: async () => cached,
      keys: async () => ["warimeshi-v4", "another-app"],
      delete: async (name: string) => {
        deleted.push(name)
        return true
      },
    },
    fetch: async () => {
      throw new Error("offline")
    },
  })
  async function request(path: string, mode: string, headers: Record<string, string> = {}) {
    let response: Promise<Response> | undefined
    listeners.get("fetch")!({
      request: {
        url: `https://test.invalid${path}`,
        method: "GET",
        mode,
        headers: new Headers(headers),
      },
      respondWith: value => {
        response = value
      },
      waitUntil: () => {},
    })
    return response!
  }
  return { listeners, deleted, request }
}

describe("offline privacy boundaries", () => {
  it("shows the offline page for authenticated navigations without a cached receipt", async () => {
    const response = await worker().request("/group/table/invite", "navigate", {
      accept: "text/html",
    })
    expect(await response.text()).toBe("offline fallback")
  })
  it("does not send HTML as an API or RSC response", async () => {
    for (const [path, headers] of [
      ["/api/payments?tableId=private", {}],
      ["/calc?_rsc=1", { RSC: "1" }],
      ["/", { "Next-Router-Prefetch": "1" }],
      ["/.well-known/oauth-authorization-server", {}],
    ] as const) {
      const response = await worker().request(path, "cors", headers)
      expect(response.status).toBe(503)
      expect(response.headers.get("cache-control")).toBe("no-store")
      expect(await response.text()).toBe("Offline")
    }
  })
  it("never substitutes an offline document for events, scripts or image requests", async () => {
    for (const path of ["/api/tables/local/events", "/_next/static/chunk.js", "/icon.svg"]) {
      expect(await worker().request(path, "cors")).toBeUndefined()
    }
  })
  it("only removes this app's old caches during activation", async () => {
    const runtime = worker()
    let work: Promise<unknown> | undefined
    runtime.listeners.get("activate")!({
      waitUntil: value => {
        work = value
      },
    })
    await work
    expect(runtime.deleted).toEqual(["warimeshi-v4"])
  })
})
