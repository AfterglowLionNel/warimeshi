const shortDate = new Intl.DateTimeFormat("ja-JP", {
  month: "numeric",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Tokyo",
})

export function eventLabel(date: string | null | undefined) {
  if (!date) return ""
  const value = new Date(date)
  return Number.isNaN(value.getTime()) ? date : shortDate.format(value)
}
