import { describe, expect, it } from "vitest"
import { applySoloOrderUpdate } from "@/lib/utils/solo-order"
import type { SoloOrder } from "@/lib/types/solo"

const original: SoloOrder = { id: "order-a", itemName: "料理", unitPrice: 300, quantity: 2, lineTotal: 600, createdAt: 1 }

describe("solo order edits against the latest stored record", () => {
  it("preserves another tab's quantity and new order while changing only price", () => {
    const another = { ...original, id: "order-b" }
    const latest = [{ ...original, quantity: 3, lineTotal: 900 }, another]
    const result = applySoloOrderUpdate(latest, original.id, { unitPrice: 400 }, original)
    expect(result).toEqual([{ ...original, unitPrice: 400, quantity: 3, lineTotal: 1200 }, another])
    expect(latest[0].unitPrice).toBe(300)
  })

  it("rejects two edits to the same field instead of overwriting the saved value", () => {
    const latest = [{ ...original, unitPrice: 500, lineTotal: 1000 }]
    expect(() => applySoloOrderUpdate(latest, original.id, { unitPrice: 400 }, original)).toThrow("別の画面で変更")
    expect(latest[0].lineTotal).toBe(1000)
  })

  it("does not recreate an order deleted while its edit dialog was open", () => {
    expect(() => applySoloOrderUpdate([], original.id, { itemName: "更新" }, original)).toThrow("削除されています")
  })

  it("allows zero yen and keeps the order identity and creation time", () => {
    const [result] = applySoloOrderUpdate([original], original.id, { unitPrice: 0 }, original)
    expect(result).toEqual({ ...original, unitPrice: 0, lineTotal: 0 })
  })

  it("rejects an invalid combined price and quantity before any write", () => {
    const latest = [{ ...original, quantity: 10000, lineTotal: 3_000_000 }]
    expect(() => applySoloOrderUpdate(latest, original.id, { unitPrice: 10_000_000 }, original)).toThrow()
    expect(latest[0].lineTotal).toBe(3_000_000)
  })
})
