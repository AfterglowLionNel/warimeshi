import { afterEach, describe, expect, it, vi } from "vitest"
import { GET } from "@/app/api/health/route"

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: { execute } }))

describe("database readiness", () => {
  afterEach(() => {
    vi.useRealTimers()
    execute.mockReset()
  })

  it("coalesces concurrent probes, creates separate responses, and does not cache a previous success", async () => {
    execute.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("database details"))
    const healthy = await Promise.all([GET(), GET(), GET()])
    expect(execute).toHaveBeenCalledTimes(1)
    for (const response of healthy) {
      expect(response.status).toBe(200)
      expect(response.headers.get("cache-control")).toContain("no-store")
      expect(await response.text()).toBe("healthy\n")
    }
    const failed = await GET()
    expect(failed.status).toBe(503)
    expect(failed.headers.get("retry-after")).toBe("2")
    expect(await failed.text()).toBe("unhealthy\n")
    expect(execute).toHaveBeenCalledTimes(2)
  })

  it("bounds the response, keeps at most one query queued, and retries once the pool recovers", async () => {
    vi.useFakeTimers()
    const query = Promise.withResolvers<void>()
    execute.mockReturnValueOnce(query.promise).mockResolvedValueOnce([])
    const slow = GET()
    await vi.advanceTimersByTimeAsync(2000)
    expect((await slow).status).toBe(503)
    const burst = await Promise.all(Array.from({ length: 30 }, GET))
    expect(burst.every(response => response.status === 503)).toBe(true)
    expect(execute).toHaveBeenCalledTimes(1)
    query.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect((await GET()).status).toBe(200)
    expect(execute).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })
})
