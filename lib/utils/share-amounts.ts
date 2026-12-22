import type { TaxiResult } from "./taxi-calculation"

export function yenGroups(amount: number, count: number, extraYenCount: number) {
  return [
    { amount: amount + 1, count: extraYenCount },
    { amount, count: count - extraYenCount },
  ].filter(line => line.count > 0)
}

/** Keep each stop together. A one-yen adjustment changes the distribution, never the stop count. */
export function taxiGroups(result: TaxiResult) {
  const stops = result.mode === "segments"
    ? result.passengers
    : [{ amount: result.perPerson, count: result.personCount, extraYenCount: result.remainder }]
  return stops.map((stop, index) => ({
    label: result.mode === "segments" ? result.segments[index].name.trim() || `${index + 1}か所目` : "同じ場所",
    count: stop.count,
    lines: yenGroups(stop.amount, stop.count, stop.extraYenCount)
      .sort((a, b) => b.count - a.count || a.amount - b.amount),
  }))
}

export function taxiText(result: TaxiResult, estimated: boolean, vehicle: string) {
  const rows = taxiGroups(result).map(group => {
    const amounts = group.lines.map(row => {
      const amount = row.amount.toLocaleString("ja-JP") + "円"
      return group.count > 1 ? `${amount} × ${row.count}人` : amount
    })
    return `${group.label}（${group.count}人） ${amounts.join("、")}`
  })
  return [`${vehicle}割り勘${estimated ? "（概算）" : ""} 合計${result.totalFare.toLocaleString("ja-JP")}円`, ...rows].join("\n")
}
