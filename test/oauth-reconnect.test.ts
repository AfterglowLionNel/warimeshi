import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import type { PGlite } from "@electric-sql/pglite"
import { and, eq, isNull } from "drizzle-orm"
import * as schema from "@/lib/db/schema"
import { createTestDatabase, type TestDatabase } from "./helpers/pglite"

// 同じ AI アプリをつなぎ直したとき、前の連携を外し、設定画面に古い連携が増え続けないようにする。

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock("@/lib/db", () => ({
  get db() {
    return state.db
  },
}))

import {
  decideAuthRequest,
  hasActiveAiConnection,
  listGrants,
  revokeGrant,
} from "@/lib/oauth/server"

let pg: PGlite
let database: TestDatabase
beforeAll(async () => {
  ;({ pg, database } = await createTestDatabase())
  state.db = database
}, 30000)
afterAll(async () => {
  await pg?.close()
})
beforeEach(() => {
  vi.stubEnv("AUTH_URL", "https://warimeshi.com")
  vi.stubEnv("MCP_ALLOWED_EMAILS", "")
  vi.stubEnv("MCP_ALLOWED_USER_IDS", "")
})

async function request(userId: string, clientId: string) {
  const id = randomUUID()
  await database.insert(schema.oauthAuthRequests).values({
    id,
    clientId,
    redirectUri: "https://chatgpt.com/connector/oauth/callback",
    codeChallenge: "x".repeat(43),
    scope: "bills.read",
    resource: "https://warimeshi.com/api/mcp",
    userId,
    expiresAt: new Date(Date.now() + 600_000),
  })
  return id
}

describe("reconnecting the same AI app", () => {
  it("hides setup only for the connected account and only until its last usable grant ends", async () => {
    const user = randomUUID()
    await database.insert(schema.users).values({ id: user, nickname: "接続確認" })
    const clientId = "test-" + randomUUID()
    await database.insert(schema.oauthClients).values({
      clientId,
      kind: "dcr",
      name: "接続確認",
      redirectUris: ["https://example.org/complete"],
    })
    const [grant] = await database
      .insert(schema.oauthGrants)
      .values({
        userId: user,
        clientId,
        scope: "bills.read",
        resource: "https://warimeshi.com/api/mcp",
      })
      .returning()
    expect(await hasActiveAiConnection(user)).toBe(false)
    expect(await listGrants(user)).toMatchObject([{ id: grant.id, active: false, provider: null }])
    const valid = new Date(Date.now() + 3600_000)
    await database.insert(schema.oauthTokens).values([
      {
        tokenHash: randomUUID(),
        grantId: grant.id,
        kind: "access",
        expiresAt: new Date(Date.now() - 60_000),
      },
      {
        tokenHash: randomUUID(),
        grantId: grant.id,
        kind: "refresh",
        expiresAt: valid,
        replacedAt: new Date(),
      },
    ])
    expect(await hasActiveAiConnection(user)).toBe(false)
    expect((await listGrants(user))[0].active).toBe(false)
    await database
      .insert(schema.oauthTokens)
      .values({ tokenHash: randomUUID(), grantId: grant.id, kind: "refresh", expiresAt: valid })
    expect(await hasActiveAiConnection(user)).toBe(true)
    expect((await listGrants(user))[0].active).toBe(true)
    const other = randomUUID()
    expect(await hasActiveAiConnection(other)).toBe(false)
    expect(await listGrants(other)).toEqual([])
    await revokeGrant(user, grant.id)
    expect(await hasActiveAiConnection(user)).toBe(false)
    expect(await listGrants(user)).toEqual([])
  })

  it("reports a provider only for its own return addresses and checks each grant independently", async () => {
    const userId = randomUUID()
    await database.insert(schema.users).values({ id: userId, nickname: "連携の確認" })
    for (const [name, redirect, active, resource] of [
      [
        "取り込み用",
        "https://claude.ai/api/mcp/auth_callback",
        true,
        "https://warimeshi.com/api/mcp",
      ],
      [
        "注文用",
        "https://chatgpt.com/connector_platform_oauth_redirect",
        false,
        "https://warimeshi.com/api/mcp",
      ],
      ["ChatGPT", "https://example.org/complete", true, "https://warimeshi.com/api/mcp"],
      ["別の環境", "https://claude.ai/api/mcp/auth_callback", true, "https://example.org/mcp"],
    ] as const) {
      const clientId = randomUUID()
      await database
        .insert(schema.oauthClients)
        .values({ clientId, kind: "dcr", name, redirectUris: [redirect] })
      const [grant] = await database
        .insert(schema.oauthGrants)
        .values({ userId, clientId, scope: "bills.read", resource })
        .returning()
      if (active)
        await database.insert(schema.oauthTokens).values({
          tokenHash: randomUUID(),
          grantId: grant.id,
          kind: "access",
          expiresAt: new Date(Date.now() + 60_000),
        })
    }
    const grants = await listGrants(userId)
    expect(grants).toHaveLength(4)
    expect(grants).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "取り込み用", provider: "Claude", active: true }),
        expect.objectContaining({ name: "注文用", provider: "ChatGPT", active: false }),
        expect.objectContaining({ name: "ChatGPT", provider: null, active: true }),
        expect.objectContaining({ name: "別の環境", provider: "Claude", active: false }),
      ]),
    )
    for (const grant of grants) {
      expect(Object.keys(grant).sort()).toEqual([
        "active",
        "createdAt",
        "id",
        "lastUsedAt",
        "name",
        "provider",
        "scope",
      ])
    }
  })

  it("keeps one active grant per app and leaves other apps alone", async () => {
    const user = randomUUID()
    await database
      .insert(schema.users)
      .values({ id: user, nickname: "持ち主", email: `${user}@example.invalid` })
    await database
      .insert(schema.oauthClients)
      .values([
        {
          clientId: "https://chatgpt.com/oauth/client.json",
          kind: "cimd",
          name: "ChatGPT",
          redirectUris: ["https://chatgpt.com/connector/oauth/callback"],
        },
        {
          clientId: "https://claude.ai/oauth/mcp-oauth-client-meta",
          kind: "cimd",
          name: "Claude",
          redirectUris: ["https://chatgpt.com/connector/oauth/callback"],
        },
      ])
      .onConflictDoNothing()
    for (let i = 0; i < 3; i++)
      expect(
        (
          await decideAuthRequest(
            await request(user, "https://chatgpt.com/oauth/client.json"),
            user,
            true,
          )
        ).ok,
      ).toBe(true)
    expect(
      (
        await decideAuthRequest(
          await request(user, "https://claude.ai/oauth/mcp-oauth-client-meta"),
          user,
          true,
        )
      ).ok,
    ).toBe(true)
    const active = await database
      .select()
      .from(schema.oauthGrants)
      .where(and(eq(schema.oauthGrants.userId, user), isNull(schema.oauthGrants.revokedAt)))
    expect(active.map(g => g.clientId).sort()).toEqual([
      "https://chatgpt.com/oauth/client.json",
      "https://claude.ai/oauth/mcp-oauth-client-meta",
    ])
  })
})
