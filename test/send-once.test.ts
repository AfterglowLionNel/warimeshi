import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { requestBody, sendOnce } from "@/lib/utils/send-once"

const body = requestBody({ orders: [{ item_name: "枝豆", unit_price: 380, quantity: 1 }] })
const target = {
  url: "/api/orders",
  refused: "保存できませんでした。",
  unknown: "結果を確認できませんでした。",
}
const send = (resending: boolean) => sendOnce(target, body, resending)

let request: ReturnType<typeof vi.fn>
const answer = (status: number, content: BodyInit | null = JSON.stringify({ error: "理由" })) =>
  request.mockImplementation(async () => new Response(content, { status }))
beforeEach(() => {
  request = vi.fn()
  vi.stubGlobal("fetch", request)
})
afterEach(() => vi.unstubAllGlobals())

describe("sending something that must be registered only once", () => {
  it("gives every new request its own number", () => {
    const numbers = [body, requestBody({ orders: [] })].map(text => JSON.parse(text).requestId)
    expect(new Set(numbers).size).toBe(2)
  })

  it("sends exactly the text it was given, each time", async () => {
    answer(200, JSON.stringify({ id: "a" }))
    await expect(send(false)).resolves.toEqual({ saved: true, data: { id: "a" } })
    await expect(send(true)).resolves.toEqual({ saved: true, data: { id: "a" } })
    expect(request.mock.calls.map(([url, init]) => [url, init.body])).toEqual([
      ["/api/orders", body],
      ["/api/orders", body],
    ])
  })

  it.each([400, 401, 403, 404, 409, 429])(
    "trusts %i for the first request: nothing was registered",
    async status => {
      answer(status)
      await expect(send(false)).resolves.toEqual({
        saved: false,
        refused: true,
        status,
        error: "理由",
      })
    },
  )

  it.each([
    [400, true],
    [409, true],
    [401, false],
    [403, false],
    [404, false],
    [429, false],
  ])("treats %i for a repeated request as refused: %s", async (status, refused) => {
    answer(status)
    await expect(send(true)).resolves.toMatchObject({ refused, error: "理由" })
  })

  it.each([500, 502, 503, 504])("never trusts %i", async status => {
    answer(status, "<html>Gateway</html>")
    for (const resending of [false, true])
      await expect(send(resending)).resolves.toMatchObject({
        saved: false,
        refused: false,
        error: target.unknown,
      })
  })

  it("does not know the result when no answer arrives", async () => {
    request.mockRejectedValue(new TypeError("Failed to fetch"))
    for (const resending of [false, true])
      await expect(send(resending)).resolves.toEqual({
        saved: false,
        refused: false,
        error: target.unknown,
      })
  })

  it("does not know the result when the answer is cut off", async () => {
    answer(200, '{"success":tr')
    await expect(send(false)).resolves.toEqual({
      saved: false,
      refused: false,
      error: target.unknown,
    })
  })

  it("explains a refusal that carries no reason", async () => {
    answer(403, "")
    await expect(send(false)).resolves.toMatchObject({
      refused: true,
      error: target.refused,
    })
  })
})
