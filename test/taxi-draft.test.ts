import { describe, expect, it } from "vitest"
import { fareErrors, initialTaxi, restoreTaxi, taxiPayload } from "@/components/taxi/taxi-draft"
import { taxiGroups, taxiText } from "@/lib/utils/share-amounts"

function stops() {
  const draft = initialTaxi()
  draft.meter = "3200"
  draft.stops[0].km = "2"
  draft.stops[1].km = "3"
  return draft
}

describe("タクシーの入力と共有", () => {
  it("starts with two empty stops and keeps legacy splits when restored", () => {
    expect(taxiPayload(initialTaxi())).toBeNull()
    const { result, payload } = taxiPayload(stops())!
    expect(payload.input.splitMethod).toBe("segment")
    expect(taxiGroups(result).map(group => group.lines[0].amount)).toEqual([640, 2560])
    const distance = restoreTaxi({
      ...payload,
      input: { ...payload.input, splitMethod: "distance" },
    })!
    expect(taxiGroups(taxiPayload(distance)!.result).map(group => group.lines[0].amount)).toEqual([
      914, 2286,
    ])
    expect(taxiPayload(restoreTaxi(payload)!)!.payload).toEqual(payload)
    const older = restoreTaxi({ ...payload, input: { ...payload.input, splitMethod: undefined } })!
    expect(older.split).toBe("segment")
    expect(taxiGroups(taxiPayload(older)!.result).map(group => group.lines[0].amount)).toEqual([
      640, 2560,
    ])
  })

  it("does not save hidden fields or allow a bad hidden adjustment to block meter input", () => {
    const draft = stops()
    draft.settings.taxi.baseKm = "0"
    draft.start = "出発地"
    draft.adjustments.push({
      name: "調整",
      id: "3",
      enabled: true,
      amount: "",
      direction: "subtract",
      type: "fixed",
    })
    expect(taxiPayload({ ...draft, estimate: true })).toBeNull()
    expect(taxiPayload(draft)?.payload.input.modifiers).toEqual([])
    expect(taxiPayload({ ...draft, multiple: false })?.payload.input.startName).toBe("")
    expect(fareErrors(draft).baseKm).toBeTruthy()
  })

  it("names both exact amounts in copied text, including when multiple riders leave together", () => {
    const draft = stops()
    draft.multiple = false
    draft.people = 3
    const copy = taxiText(taxiPayload(draft)!.result, false, "タクシー")
    expect(copy).toContain("1,067円 × 2人")
    expect(copy).toContain("1,066円 × 1人")
    draft.multiple = true
    draft.stops[0].count = 3
    draft.stops[1].count = 2
    for (const amount of [0, 1, 2, 26, 103, 3200, 100000000]) {
      draft.meter = String(amount)
      const lines = taxiGroups(taxiPayload(draft)!.result).flatMap(g => g.lines)
      expect(lines.reduce((n, r) => n + r.amount * r.count, 0)).toBe(amount)
      expect(lines.reduce((n, r) => n + r.count, 0)).toBe(5)
    }
  })

  it("keeps older seven-person distance receipts grouped by stop even with rounding", () => {
    const draft = stops()
    draft.split = "distance"
    draft.stops[0].count = 2
    draft.stops[1] = { ...draft.stops[1], count: 5, km: "2" }
    const { result } = taxiPayload(draft)!
    expect(taxiGroups(result)).toEqual([
      { label: "1か所目", count: 2, lines: [{ amount: 267, count: 2 }] },
      {
        label: "2か所目",
        count: 5,
        lines: [
          { amount: 533, count: 4 },
          { amount: 534, count: 1 },
        ],
      },
    ])
    expect(taxiText(result, false, "タクシー").split("\n")).toEqual([
      "タクシー割り勘 合計3,200円",
      "1か所目（2人） 267円 × 2人",
      "2か所目（5人） 533円 × 4人、534円 × 1人",
    ])
  })

  it("never sends the payer's display name or choice in a table save", () => {
    const draft = stops()
    const plain = taxiPayload(draft)!
    draft.payee = { id: "selected-share", name: "立て替えた人" }
    expect(taxiPayload(draft)!.payload).toEqual(plain.payload)
    expect(restoreTaxi(plain.payload)?.payee).toBeUndefined()
  })

  it("preserves the active vehicle, modifiers, and the distance estimate across a save", () => {
    const draft = stops()
    draft.estimate = true
    draft.night = true
    draft.vehicle = "daiko"
    draft.adjustments.push({
      name: "割引",
      id: "4",
      enabled: true,
      amount: "12.5",
      direction: "subtract",
      type: "percent",
    })
    const calc = taxiPayload(draft)!
    expect(calc.payload.input.segmentMeterFare).toBe("")
    expect(taxiPayload(restoreTaxi(calc.payload)!)).toEqual(calc)
  })
})
