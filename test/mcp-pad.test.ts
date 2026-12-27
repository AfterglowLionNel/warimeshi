import { afterEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import { checkPadToken, issuePadToken } from "@/lib/mcp/confirm"
import { ORDER_PAD_HTML } from "@/lib/mcp/widget/order-pad.generated"
import { buildOrderPadModule } from "../scripts/build-widget.mjs"

describe("order pad token", () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })
  it("is bound to the grant and the bill, and expires after two hours", () => {
    vi.stubEnv("MCP_CONFIRM_SECRET", "test-secret-test-secret-test-secret")
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-11-27T10:00:00Z"))
    const token = issuePadToken("grant-a", "bill-1")
    expect(checkPadToken(token, "grant-a", "bill-1")).toMatchObject({ ok: true })
    expect(checkPadToken(token, "grant-b", "bill-1")).toEqual({ ok: false, reason: "mismatch" })
    expect(checkPadToken(token, "grant-a", "bill-2")).toEqual({ ok: false, reason: "mismatch" })
    const [nonce, expires, mac] = token.split(".")
    expect(
      checkPadToken(
        `${nonce}.${(parseInt(expires, 36) + 60_000).toString(36)}.${mac}`,
        "grant-a",
        "bill-1",
      ),
    ).toEqual({ ok: false, reason: "mismatch" })
    expect(checkPadToken("not-a-token", "grant-a", "bill-1")).toEqual({
      ok: false,
      reason: "malformed",
    })
    vi.setSystemTime(new Date("2026-11-27T11:59:00Z"))
    expect(checkPadToken(token, "grant-a", "bill-1")).toMatchObject({ ok: true })
    vi.setSystemTime(new Date("2026-11-27T12:00:01Z"))
    expect(checkPadToken(token, "grant-a", "bill-1")).toEqual({ ok: false, reason: "expired" })
  })
})

describe("order pad widget", () => {
  it("is generated from the current source and loads nothing from outside", () => {
    expect(readFileSync("lib/mcp/widget/order-pad.generated.ts", "utf8")).toBe(
      buildOrderPadModule(),
    )
    expect(ORDER_PAD_HTML).toContain("globalThis.ExtApps")
    expect(ORDER_PAD_HTML).not.toContain("/*__EXT_APPS_BUNDLE__*/")
    // 画面の iframe は外部の読み込みを許さない。スクリプト・スタイル・画像を外から読んでいないこと。
    expect(ORDER_PAD_HTML).not.toMatch(/<script[^>]+src=|<link[^>]+href=|<img[^>]+src=|@import\s/i)
  })
})
