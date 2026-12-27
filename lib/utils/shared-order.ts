type SharedLine = {
  source_unit_price?: number | null
  source_quantity?: number | null
  line_total: number
}

// Member removal, individual edits and filtering can leave only part of a dish.
// Show the original price/quantity only while it describes every visible share.
export function sharedOrderSource(lines: readonly SharedLine[]) {
  const first = lines[0]
  if (!first || first.source_unit_price == null || first.source_quantity == null) return null
  if (
    !lines.every(
      line =>
        line.source_unit_price === first.source_unit_price &&
        line.source_quantity === first.source_quantity,
    )
  )
    return null
  if (
    lines.reduce((sum, line) => sum + line.line_total, 0) !==
    first.source_unit_price * first.source_quantity
  )
    return null
  return { unitPrice: first.source_unit_price, quantity: first.source_quantity }
}
