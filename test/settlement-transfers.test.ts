import { describe, expect, it } from "vitest"
import { netTransfers } from "@/lib/utils/settlement-transfers"

const order = ["a", "b", "c", "d"]
const sum = (rows: { amount: number }[]) => rows.reduce((n, row) => n + row.amount, 0)

describe("netTransfers", () => {
  it("matches the single-payer settlement: everyone sends their own share to the payer", () => {
    const shares = { a: 2998, b: 2998, c: 2997, d: 2997 }
    expect(netTransfers(order, shares, { a: 11990 })).toEqual([
      { from: "b", to: "a", amount: 2998 },
      { from: "c", to: "a", amount: 2997 },
      { from: "d", to: "a", amount: 2997 },
    ])
    // 負担が0円の人には送金が無い。
    expect(
      netTransfers(order, { a: 4000, b: 4000, c: 4000, d: 0 }, { a: 12000 }).map(t => t.from),
    ).toEqual(["b", "c"])
  })
  it("settles two payers with as few transfers as the greedy match gives", () => {
    const shares = { a: 5000, b: 5000, c: 5000, d: 5000 }
    const transfers = netTransfers(order, shares, { a: 12000, b: 8000 })
    expect(transfers).toEqual([
      { from: "c", to: "a", amount: 5000 },
      { from: "d", to: "a", amount: 2000 },
      { from: "d", to: "b", amount: 3000 },
    ])
    expect(sum(transfers)).toBe(10000)
  })
  it("lets a payer who paid less than their share send the difference", () => {
    expect(
      netTransfers(order, { a: 3000, b: 3000, c: 3000, d: 3000 }, { a: 11000, b: 1000 }),
    ).toEqual([
      { from: "c", to: "a", amount: 3000 },
      { from: "d", to: "a", amount: 3000 },
      { from: "b", to: "a", amount: 2000 },
    ])
  })
  it("conserves money and is deterministic for many shapes", () => {
    for (let seed = 1; seed <= 200; seed++) {
      let x = (seed * 2654435761) % 4294967296
      const next = () => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296
      const ids = Array.from({ length: 2 + Math.floor(next() * 7) }, (_, i) => `m${i}`)
      const shares = Object.fromEntries(ids.map(id => [id, Math.floor(next() * 9000)]))
      const total = Object.values(shares).reduce((n, v) => n + v, 0)
      const paid: Record<string, number> = {}
      let rest = total
      const payers = ids.slice(0, 1 + Math.floor(next() * Math.min(3, ids.length)))
      payers.forEach((id, i) => {
        const amount = i === payers.length - 1 ? rest : Math.floor(next() * rest)
        paid[id] = amount
        rest -= amount
      })
      const transfers = netTransfers(ids, shares, paid)
      expect(netTransfers(ids, shares, paid)).toEqual(transfers)
      expect(transfers.every(t => t.amount > 0 && t.from !== t.to)).toBe(true)
      expect(transfers.length).toBeLessThanOrEqual(Math.max(0, ids.length - 1))
      for (const id of ids) {
        const out = sum(transfers.filter(t => t.from === id)),
          into = sum(transfers.filter(t => t.to === id))
        expect((shares[id] ?? 0) - (paid[id] ?? 0)).toBe(out - into)
      }
    }
  })
  it("refuses amounts that do not add up", () => {
    expect(() => netTransfers(order, { a: 1000, b: 1000 }, { a: 1500 })).toThrow()
    expect(() => netTransfers(order, { a: -1, b: 1 }, {})).toThrow()
  })
})
