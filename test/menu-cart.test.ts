import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  changeQuantity,
  dropMissingLines,
  findLine,
  hasRoomFor,
  isConclusive,
  MAX_LINES,
  MAX_QTY,
  readCart,
  saveCart,
  type CartLine,
} from "@/components/group/menu/cart"

const line = (itemId: string, memberIds: string[], qty = 1): CartLine => ({
  itemId,
  memberIds,
  qty,
})
const full = Array.from({ length: MAX_LINES }, (_, i) => line(`item-${i}`, ["a"]))

describe("changing the quantity of a line", () => {
  it("adds a line, then counts it up and down, and drops it at zero", () => {
    const beer = { itemId: "beer", memberIds: ["a"] }
    const one = changeQuantity([], beer, 1)
    expect(one).toEqual([line("beer", ["a"], 1)])
    const two = changeQuantity(one, beer, 1)
    expect(two).toEqual([line("beer", ["a"], 2)])
    expect(changeQuantity(two, beer, -1)).toEqual(one)
    expect(changeQuantity(one, beer, -1)).toEqual([])
  })

  it("keeps the same item apart for different people", () => {
    const lines = [line("beer", ["a"]), line("beer", ["a", "b"])]
    expect(changeQuantity(lines, { itemId: "beer", memberIds: ["b"] }, 1)).toEqual([
      ...lines,
      line("beer", ["b"]),
    ])
    expect(changeQuantity(lines, { itemId: "beer", memberIds: ["a"] }, -1)).toEqual([lines[1]])
  })

  it("treats the same people as one line whatever order they were chosen in", () => {
    const lines = [line("beer", ["a", "b"])]
    expect(findLine(lines, { itemId: "beer", memberIds: ["b", "a"] })).toBe(lines[0])
    expect(changeQuantity(lines, { itemId: "beer", memberIds: ["b", "a"] }, 1)).toEqual([
      line("beer", ["a", "b"], 2),
    ])
  })

  it("leaves the cart alone when there is nothing to reduce", () => {
    const lines = [line("beer", ["a"])]
    expect(changeQuantity(lines, { itemId: "tea", memberIds: ["a"] }, -1)).toBe(lines)
  })

  it("stops at the largest quantity", () => {
    const lines = [line("beer", ["a"], MAX_QTY)]
    expect(changeQuantity(lines, { itemId: "beer", memberIds: ["a"] }, 1)).toEqual(lines)
  })

  it("adds no line to a full cart but still changes the ones in it", () => {
    expect(changeQuantity(full, { itemId: "beer", memberIds: ["a"] }, 1)).toBe(full)
    const changed = changeQuantity(full, { itemId: "item-0", memberIds: ["a"] }, 1)
    expect(changed).toHaveLength(MAX_LINES)
    expect(changed[0].qty).toBe(2)
  })
})

describe("lines whose item or person is gone", () => {
  const byId = (...ids: string[]) => new Map(ids.map(id => [id, { id }]))

  it("keeps only the lines that can still be ordered", () => {
    const beer = line("beer", ["a"], 3)
    const shared = line("salad", ["a", "b"])
    const lines = [beer, line("tea", ["a"]), line("beer", ["c"]), shared, line("beer", ["a", "c"])]
    expect(dropMissingLines(lines, byId("beer", "salad"), byId("a", "b"))).toEqual([beer, shared])
  })

  it("gives their room back in a full cart", () => {
    const items = byId("beer", ...full.map(({ itemId }) => itemId))
    const cart = [...full.slice(1), line("item-0", ["b"])]
    const beer = { itemId: "beer", memberIds: ["a"] }
    expect(hasRoomFor(dropMissingLines(cart, items, byId("a", "b")), beer)).toBe(false)
    const left = dropMissingLines(cart, items, byId("a"))
    expect(hasRoomFor(left, beer)).toBe(true)
    expect(changeQuantity(left, beer, 1)).toEqual([...full.slice(1), line("beer", ["a"])])
  })
})

describe("whether a failed answer proves that no order is left", () => {
  it("trusts any refusal of the first request", () => {
    const refused = [400, 401, 403, 404, 409, 429]
    expect(refused.filter(status => isConclusive(status, false))).toEqual(refused)
  })

  it("trusts only the answers given after looking for the first request when sending again", () => {
    const refused = [400, 401, 403, 404, 409, 429]
    expect(refused.filter(status => isConclusive(status, true))).toEqual([400, 409])
  })

  it.each([500, 502, 503, 504])("never trusts %i", status => {
    expect(isConclusive(status, false)).toBe(false)
    expect(isConclusive(status, true)).toBe(false)
  })
})

describe("the cart kept in the browser", () => {
  const key = "wm-menu-cart:table:user"
  let storage: Map<string, string>
  beforeEach(() => {
    storage = new Map()
    vi.stubGlobal("sessionStorage", {
      getItem: (name: string) => storage.get(name) ?? null,
      setItem: (name: string, value: string) => storage.set(name, value),
      removeItem: (name: string) => storage.delete(name),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it("returns what was saved", () => {
    const saved = { cart: [line("beer", ["a", "b"], MAX_QTY)], who: ["a", "b"], share: true }
    saveCart(key, saved)
    expect(readCart(key)).toEqual(saved)
  })

  it("returns the order whose result is still unknown, exactly as it was sent", () => {
    const sent = { body: '{"requestId":"1","orders":[{"quantity":3}]}', count: 3 }
    saveCart(key, { cart: [line("beer", ["a"], 3)], who: ["a"], share: false, sent })
    expect(readCart(key)?.sent).toEqual(sent)
  })

  it.each([null, "x", {}, { count: 1 }, { body: 1, count: 1 }, { body: "{}", count: "1" }])(
    "drops a sent order it cannot send again: %j",
    sent => {
      const cart = [line("beer", ["a"])]
      storage.set(key, JSON.stringify({ cart, who: ["a"], share: false, sent }))
      expect(readCart(key)).toEqual({ cart, who: ["a"], share: false })
    },
  )

  it("forgets the choice of people together with an empty cart", () => {
    saveCart(key, { cart: [line("beer", ["a"])], who: ["a"], share: false })
    saveCart(key, { cart: [], who: ["a"], share: false })
    expect(storage.has(key)).toBe(false)
    expect(readCart(key)).toBeNull()
  })

  it.each(["", "{", "null", "[]", '{"cart":"x"}'])("ignores %j", value => {
    storage.set(key, value)
    expect(readCart(key)).toBeNull()
  })

  it("drops only the lines it cannot use", () => {
    const good = line("beer", ["a"], 2)
    const cart = [
      null,
      { ...good, itemId: 1 },
      { ...good, memberIds: "a" },
      { ...good, memberIds: [1] },
      { ...good, qty: 0 },
      { ...good, qty: 1.5 },
      { ...good, qty: MAX_QTY + 1 },
      good,
    ]
    storage.set(key, JSON.stringify({ cart, who: ["a", 1], share: "yes" }))
    expect(readCart(key)).toEqual({ cart: [good], who: ["a"], share: false })
  })

  it("reads no more lines than one request can hold", () => {
    storage.set(key, JSON.stringify({ cart: [...full, line("beer", ["a"])] }))
    expect(readCart(key)).toEqual({ cart: full, who: [], share: false })
  })

  it("keeps working where the browser refuses to store anything", () => {
    const refuse = () => {
      throw new DOMException("denied", "SecurityError")
    }
    vi.stubGlobal("sessionStorage", { getItem: refuse, setItem: refuse, removeItem: refuse })
    expect(readCart(key)).toBeNull()
    expect(() => saveCart(key, { cart: full, who: [], share: false })).not.toThrow()
    expect(() => saveCart(key, { cart: [], who: [], share: false })).not.toThrow()
  })
})
