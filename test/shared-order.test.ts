import { describe, expect, it } from "vitest"
import { sharedOrderSource } from "@/lib/utils/shared-order"

describe("shared order source display", () => {
  const lines = [500, 499].map(line_total => ({
    line_total,
    source_unit_price: 333,
    source_quantity: 3,
  }))
  it("shows the whole dish once, including uneven yen shares", () => {
    expect(sharedOrderSource(lines)).toEqual({ unitPrice: 333, quantity: 3 })
  })
  it("does not show the whole quantity after deleting or filtering a share", () => {
    expect(sharedOrderSource(lines.slice(1))).toBeNull()
  })
  it("does not show obsolete source values after a partial edit", () => {
    expect(sharedOrderSource([lines[0], { ...lines[1], line_total: 600 }])).toBeNull()
    expect(
      sharedOrderSource([lines[0], { ...lines[1], source_unit_price: 499, source_quantity: 1 }]),
    ).toBeNull()
  })
  it("keeps old orders without source quantities usable", () => {
    expect(sharedOrderSource([{ line_total: 500 }])).toBeNull()
    expect(sharedOrderSource([])).toBeNull()
  })
})
