import { describe, it, expect, vi } from "vitest"
import { readJson } from "@/lib/security/read-json"

describe("bounded request JSON", () => {
  it("reads UTF-8 without changing the payload", async () => {
    const payload = { name: "割り勘", amount: 123 }
    expect(
      await readJson(
        new Request("http://localhost", { method: "POST", body: JSON.stringify(payload) }),
      ),
    ).toEqual(payload)
  })
  it("rejects oversized bodies with missing or false Content-Length", async () => {
    for (const headers of [{}, { "Content-Length": "1" }, { "Content-Length": "99999" }]) {
      expect(
        await readJson(
          new Request("http://localhost", {
            method: "POST",
            headers: new Headers(headers as Record<string, string>),
            body: JSON.stringify("x".repeat(1024)),
          }),
          512,
        ),
      ).toBeNull()
    }
  })
  it("cancels incomplete bodies after the deadline", async () => {
    vi.useFakeTimers()
    try {
      const cancel = vi.fn()
      const body = new ReadableStream({ cancel })
      const result = readJson(
        new Request("http://localhost", { method: "POST", body, duplex: "half" } as RequestInit),
      )
      await vi.advanceTimersByTimeAsync(15_000)
      expect(await result).toBeNull()
      expect(cancel).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })
})
