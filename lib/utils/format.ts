// Currency formatting utilities
export function formatCurrency(amount: number | null | undefined): string {
  if (amount == null || isNaN(amount)) return "¥0"
  return `¥${amount.toLocaleString("ja-JP")}`
}

export function formatYen(amount: number) {
  return amount.toLocaleString("ja-JP") + "円"
}
