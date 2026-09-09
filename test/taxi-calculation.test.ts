import { describe, expect, it } from "vitest"
import { calculateTaxi } from "@/lib/utils/taxi-calculation"

const settings = { baseKm: 1, basePrice: 500, perKmPrice: 300, pickupFee: 0 }
describe("taxi inputs and persisted calculations", () => {
  it("rejects fractional/overflow/non-numeric fares and invalid people", () => {
    for (const totalAmount of ["", " ", "0.1", "12.5", "100000001", "-1", "Infinity", "12abc", "1e2", "0x10", "+10", "10 "]) {
      expect(calculateTaxi({ mode: "total", settings, input: { totalAmount } })).toBeNull()
    }
    expect(calculateTaxi({ mode: "total", settings, input: { totalAmount: "3000", totalPersonCount: 0 } })).toBeNull()
  })
  it("conserves yen at every supported total-mode head count", () => {
    for (let count = 1; count <= 30; count++) for (const fare of [0, 1, 29, 3200, 100_000_000]) {
      const result = calculateTaxi({ mode: "total", settings, input: { totalAmount: String(fare), totalPersonCount: count } })
      expect(result?.mode).toBe("total")
      if (result?.mode !== "total") throw new Error("result missing")
      expect(result.perPerson * count + result.remainder).toBe(fare)
      expect(result.remainder).toBeLessThan(count)
    }
  })
  it("rejects malformed meter and equal-surcharge text without changing its value", () => {
    const base = { mode: "segments", settings, input: { segmentMeterFare: "3200", segments: [{ id: "1", name: "A", distanceKm: 2, dropCount: 2 }] } }
    for (const invalid of ["12.5", "-1", "1e2", "0x10", " ", "100000001"]) {
      expect(calculateTaxi({ ...base, input: { ...base.input, segmentMeterFare: invalid } })).toBeNull()
      expect(calculateTaxi({ ...base, input: { ...base.input, segmentEqualSurcharge: invalid } })).toBeNull()
    }
    expect(calculateTaxi({ ...base, input: { ...base.input, segmentMeterFare: "" } })).toBeNull()
    expect(calculateTaxi({ ...base, input: { ...base.input, segmentEqualSurcharge: "" } })?.totalFare).toBe(3200)
    expect(calculateTaxi({ ...base, input: { ...base.input, segmentMeterFare: "0" } })?.totalFare).toBe(0)
  })
  it("rejects incomplete, duplicate or excessive segments instead of omitting people", () => {
    const base = { mode: "segments", settings, input: { segmentMeterFare: "3200", segments: [{ id: "1", name: "A", distanceKm: 2, dropCount: 2 }] } }
    expect(calculateTaxi({ ...base, input: { ...base.input, segments: [...base.input.segments, { id: "2", name: "B", distanceKm: 0, dropCount: 1 }] } })).toBeNull()
    expect(calculateTaxi({ ...base, input: { ...base.input, segments: [...base.input.segments, ...base.input.segments] } })).toBeNull()
    expect(calculateTaxi({ ...base, input: { ...base.input, segmentEqualSurcharge: "0.5" } })).toBeNull()
  })
  it("allocates multiple drop-offs and equal surcharges without overcollection", () => {
    for (const meter of [1, 3200, 99999]) for (const surcharge of [0, 1, 103]) {
      const result = calculateTaxi({ mode: "segments", settings, input: { segmentMeterFare: String(meter), segmentEqualSurcharge: String(surcharge), segments: [
        { id: "1", name: "近く", distanceKm: 1.5, dropCount: 3 }, { id: "2", name: "遠く", distanceKm: 4.7, dropCount: 2 },
      ] } })
      if (result?.mode !== "segments") throw new Error("result missing")
      expect(result.passengers.reduce((n, p) => n + p.totalAmount, 0)).toBe(meter + surcharge)
      for (const person of result.passengers) {
        expect(person.amount).toBeGreaterThanOrEqual(0)
        expect(person.amount * person.count + person.extraYenCount).toBe(person.totalAmount)
      }
    }
  })
  it("caps discounts at zero and supports zero fare across drop-offs", () => {
    const result = calculateTaxi({ mode: "segments", settings, input: { segmentInputMode: "distance", segments: [{ id: "1", name: "A", distanceKm: 2, dropCount: 3 }], modifiers: [{ id: "discount", name: "割引", amount: 99999, type: "fixed", direction: "subtract", enabled: true }] } })
    expect(result?.totalFare).toBe(0)
    if (result?.mode !== "segments") throw new Error("result missing")
    expect(result.passengers[0].totalAmount).toBe(0)
  })
})
