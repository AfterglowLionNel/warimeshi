import { describe, expect, it } from "vitest"
import { taxiExamples, type DropOff, type FareEntry } from "@/components/guide/taxi-examples"
import { initialTaxi, taxiPayload } from "@/components/taxi/taxi-draft"
import { taxiGroups } from "@/lib/utils/share-amounts"

/** 使い方の画像と同じ内容を入れたときの、1人ずつの金額。 */
function amounts(dropOff: DropOff, fare: FareEntry) {
  const draft = {
    ...initialTaxi(),
    multiple: dropOff === "stops",
    estimate: fare === "estimate",
    meter: "3000",
    distance: "5",
    people: 3,
    stops: [
      { id: "1", name: "たかし", km: "2", count: 1 },
      { id: "2", name: "あかり", km: "3", count: 1 },
    ],
  }
  const calculation = taxiPayload(draft)
  if (!calculation) throw new Error("計算できない入力です")
  return taxiGroups(calculation.result).flatMap(group => group.lines.map(line => line.amount))
}

describe("タクシー割り勘の使い方", () => {
  it.each([
    ["stops", "meter"],
    ["stops", "estimate"],
    ["same", "meter"],
    ["same", "estimate"],
  ] as const)("%s・%s の例の金額は、計算の結果と同じ", (dropOff, fare) => {
    const shares = taxiExamples[dropOff][fare].shares.map(share => share.amount)
    expect(shares).toEqual(amounts(dropOff, fare))
  })
})
