import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import type { PGlite } from "@electric-sql/pglite"
import { Client } from "@modelcontextprotocol/client"
import { InMemoryTransport } from "@modelcontextprotocol/server"
import { createTestDatabase } from "./helpers/pglite"

// AI アプリが画像を読めるかを確かめる道具。指定した利用者にだけ出て、画像を1枚返す。

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock("@/lib/db", () => ({ get db() { return state.db } }))

import { createWarimeshiServer, _test } from "@/lib/mcp/tools"

let pg: PGlite

beforeAll(async () => { const t = await createTestDatabase(); pg = t.pg; state.db = t.database }, 30000)
afterAll(async () => { await pg?.close() })
afterEach(() => { vi.unstubAllEnvs() })

async function connect(userId: string) {
  const server = createWarimeshiServer({ userId, grantId: randomUUID(), clientId: "test-client", scopes: ["bills.read"] })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await server.connect(serverSide)
  const client = new Client({ name: "test", version: "1.0.0" })
  await client.connect(clientSide)
  return client
}

describe("get_test_image", () => {
  it("is offered only to the users listed in MCP_IMAGE_TEST_USER_IDS", async () => {
    const allowed = randomUUID(), other = randomUUID()
    vi.stubEnv("MCP_IMAGE_TEST_USER_IDS", ` ${allowed} ,${randomUUID()}`)
    expect(_test.imageTestAllowed(allowed)).toBe(true)
    expect(_test.imageTestAllowed(other)).toBe(false)
    const names = async (userId: string) => (await (await connect(userId)).listTools()).tools.map(t => t.name)
    expect(await names(allowed)).toContain("get_test_image")
    expect(await names(other)).not.toContain("get_test_image")
    vi.stubEnv("MCP_IMAGE_TEST_USER_IDS", "")
    expect(await names(allowed)).not.toContain("get_test_image")
  })

  it("returns one PNG image and keeps the item names and prices out of the text", async () => {
    const userId = randomUUID()
    vi.stubEnv("MCP_IMAGE_TEST_USER_IDS", userId)
    const result = await (await connect(userId)).callTool({ name: "get_test_image", arguments: {} })
    const content = result.content as { type: string; text?: string; data?: string; mimeType?: string }[]
    const images = content.filter(c => c.type === "image")
    expect(images).toHaveLength(1)
    expect(images[0].mimeType).toBe("image/png")
    expect(Buffer.from(images[0].data!, "base64").subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a")
    const text = content.filter(c => c.type === "text").map(c => c.text).join("\n")
    for (const word of ["梅しそ", "天ぷら", "レモンサワー", "おにぎり", "わらび餅", "638", "917", "482", "356", "449"]) expect(text).not.toContain(word)
  })
})
