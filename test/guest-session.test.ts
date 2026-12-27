import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// Unit-level transport/storage doubles; this does not claim a browser or OAuth test.
describe("guest identity during transport failures", () => {
  let storage: Map<string, string>
  beforeEach(() => {
    vi.resetModules()
    storage = new Map()
    vi.stubGlobal("window", {})
    vi.stubGlobal("navigator", {})
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each([503, 429])(
    "retains the same guest after HTTP %i and recovers without creating another user",
    async status => {
      const guest = await import("@/lib/guest/guest-session")
      guest.setGuestSession("existing-token", "existing-user")
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response("{}", { status }))
        .mockResolvedValueOnce(Response.json({ userId: "existing-user" }))
      vi.stubGlobal("fetch", fetchMock)
      await expect(guest.getOrCreateGuestSession()).rejects.toThrow("保持")
      expect(guest.getGuestToken()).toBe("existing-token")
      expect(await guest.getOrCreateGuestSession()).toEqual({
        token: "existing-token",
        userId: "existing-user",
      })
      expect(fetchMock.mock.calls.every(([, options]) => !options.method)).toBe(true)
    },
  )
  it.each([new TypeError("network"), new DOMException("timeout", "TimeoutError")])(
    "keeps recovery information on a connection failure",
    async failure => {
      const guest = await import("@/lib/guest/guest-session")
      guest.setGuestSession("existing-token", "existing-user")
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure))
      await expect(guest.getOrCreateGuestSession()).rejects.toThrow("保持")
      expect(guest.getGuestToken()).toBe("existing-token")
      expect(guest.getGuestUserId()).toBe("existing-user")
    },
  )
  it("replaces a confirmed expired token with one new guest", async () => {
    const guest = await import("@/lib/guest/guest-session")
    guest.setGuestSession("expired-token", "existing-user")
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 401 }))
      .mockResolvedValueOnce(Response.json({ guestToken: "new-token", userId: "new-user" }))
    vi.stubGlobal("fetch", fetchMock)
    expect(await guest.getOrCreateGuestSession()).toEqual({
      token: "new-token",
      userId: "new-user",
    })
    expect(guest.getGuestToken()).toBe("new-token")
    expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual([undefined, "POST"])
  })
  it("does not fall back to a guest when the account lookup fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 503 }))
    vi.stubGlobal("fetch", fetchMock)
    const { fetchClientUser } = await import("@/lib/auth/client-user")
    await expect(fetchClientUser()).rejects.toThrow("再試行")
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it("recovers a cookie-only guest after a confirmed signed-out profile", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 401 }))
      .mockResolvedValueOnce(Response.json({ userId: "cookie-guest", nickname: "ゲスト" }))
    vi.stubGlobal("fetch", fetchMock)
    const { fetchClientUser } = await import("@/lib/auth/client-user")
    expect(await fetchClientUser()).toMatchObject({ id: "cookie-guest", isGuest: true })
    expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/guest")
    expect(fetchMock.mock.calls[1][1].headers).toEqual({})
  })
})
