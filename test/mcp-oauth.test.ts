import { createHash } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { checkConfirmCode, issueConfirmCode, requestIdFromNonce } from "@/lib/mcp/confirm"
import {
  hashToken,
  parseScopes,
  redirectMatches,
  sameResource,
  userAllowed,
  validRedirectUri,
  verifyPkce,
} from "@/lib/oauth/config"
import { parseEventDate } from "@/lib/services/tables"

const env = { ...process.env }
beforeEach(() => {
  process.env.MCP_CONFIRM_SECRET = "test-secret"
  process.env.AUTH_URL = "https://warimeshi.com"
})
afterEach(() => {
  process.env = { ...env }
})

describe("confirm code", () => {
  const scope = {
    kind: "orders",
    grantId: "g1",
    tableId: "t1",
    input: { a: 1 },
    state: "billing:0",
  }
  it("accepts the same input and state", () => {
    const code = issueConfirmCode(scope)
    expect(checkConfirmCode(code, scope).ok).toBe(true)
  })
  it("rejects a changed input, state, table or grant", () => {
    const code = issueConfirmCode(scope)
    expect(checkConfirmCode(code, { ...scope, input: { a: 2 } }).ok).toBe(false)
    expect(checkConfirmCode(code, { ...scope, state: "billing:1" }).ok).toBe(false)
    expect(checkConfirmCode(code, { ...scope, tableId: "t2" }).ok).toBe(false)
    expect(checkConfirmCode(code, { ...scope, grantId: "g2" }).ok).toBe(false)
    expect(checkConfirmCode("garbage", scope).ok).toBe(false)
  })
  it("derives the same UUID request id from the same nonce", () => {
    const a = requestIdFromNonce("g1", "n1"),
      b = requestIdFromNonce("g1", "n1")
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(requestIdFromNonce("g2", "n1")).not.toBe(a)
  })
})

describe("oauth helpers", () => {
  it("verifies PKCE S256", () => {
    const verifier = "a".repeat(43)
    const challenge = createHash("sha256").update(verifier).digest("base64url")
    expect(verifyPkce(verifier, challenge)).toBe(true)
    expect(verifyPkce("b".repeat(43), challenge)).toBe(false)
    expect(verifyPkce("short", challenge)).toBe(false)
  })
  it("matches redirect URIs exactly except loopback ports", () => {
    expect(
      redirectMatches(
        ["https://claude.ai/api/mcp/auth_callback"],
        "https://claude.ai/api/mcp/auth_callback",
      ),
    ).toBe(true)
    expect(
      redirectMatches(
        ["https://claude.ai/api/mcp/auth_callback"],
        "https://claude.ai/api/mcp/auth_callback/x",
      ),
    ).toBe(false)
    expect(redirectMatches(["http://127.0.0.1:1234/cb"], "http://127.0.0.1:5555/cb")).toBe(true)
    expect(redirectMatches(["http://127.0.0.1:1234/cb"], "http://127.0.0.1:5555/other")).toBe(false)
    expect(validRedirectUri("http://example.com/cb")).toBe(false)
    expect(validRedirectUri("https://chatgpt.com/connector_platform_oauth_redirect")).toBe(true)
  })
  it("accepts only the MCP resource of this site", () => {
    expect(sameResource("https://warimeshi.com/api/mcp")).toBe(true)
    expect(sameResource(undefined)).toBe(true)
    expect(sameResource("https://evil.example/api/mcp")).toBe(false)
    expect(sameResource("https://warimeshi.com/api/other")).toBe(false)
  })
  it("parses scopes and rejects unknown ones", () => {
    expect(parseScopes(null)).toEqual(["bills.read", "bills.write", "settlement.write"])
    expect(parseScopes("bills.read")).toEqual(["bills.read"])
    expect(parseScopes("bills.read admin")).toBeNull()
    expect(parseScopes("bills.read offline_access")).toEqual(["bills.read"])
    expect(parseScopes("offline_access")).toBeNull()
  })
  it("limits users by the allow lists and never allows guests", () => {
    expect(userAllowed({ id: "u1", email: null, isGuestUser: true })).toBe(false)
    expect(userAllowed({ id: "u1", email: null, isGuestUser: false })).toBe(true)
    process.env.MCP_ALLOWED_EMAILS = "owner@example.com"
    expect(userAllowed({ id: "u1", email: "Owner@Example.com", isGuestUser: false })).toBe(true)
    expect(userAllowed({ id: "u2", email: "other@example.com", isGuestUser: false })).toBe(false)
  })
  it("hashes tokens", () => {
    expect(hashToken("x")).toHaveLength(64)
  })
})

describe("event date", () => {
  it("rejects impossible calendar dates instead of rolling over", () => {
    expect(parseEventDate("2026-02-31")).toBeNull()
    expect(parseEventDate("2026-13-01")).toBeNull()
    expect(parseEventDate("2026-02-28")?.toISOString()).toBe("2026-02-28T00:00:00.000Z")
    expect(parseEventDate("2026-11-27T19:00:00+09:00")).not.toBeNull()
  })
})
