import type { TaxiResult } from "./taxi-calculation"

export function yenGroups(amount: number, count: number, extraYenCount: number) {
  return [
    { amount: amount + 1, count: extraYenCount },
    { amount, count: count - extraYenCount },
  ].filter(line => line.count > 0)
}

export function taxiLines(result: TaxiResult) {
  const stops = result.mode === "segments"
    ? result.passengers
    : [{ name: "", amount: result.perPerson, count: result.personCount, extraYenCount: result.remainder }]
  return stops.flatMap((stop, i) => yenGroups(stop.amount, stop.count, stop.extraYenCount)
    .map(row => ({
      ...row,
      label: result.mode === "segments" ? result.segments[i].name.trim() || `${i + 1}か所目` : "1人あたり",
      showCount: stop.count > 1,
    })))
}

export function taxiText(result: TaxiResult, estimated: boolean, vehicle: string) {
  return [
    `${vehicle}割り勘${estimated ? "（概算）" : ""}　合計${result.totalFare.toLocaleString("ja-JP")}円`,
    ...taxiLines(result).map(row =>
      `${row.label}　${row.amount.toLocaleString("ja-JP")}円${row.showCount ? ` × ${row.count}人` : ""}`),
  ].join("\n")
}
