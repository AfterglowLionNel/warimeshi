import { describe, expect, it } from "vitest"
import { calculateTaxi } from "@/lib/utils/taxi-calculation"

const settings = { baseKm: 1, basePrice: 500, perKmPrice: 300, pickupFee: 0 }
describe("taxi inputs and persisted calculations", () => {
  it("rejects fractional/overflow/non-numeric fares and invalid people", () => {
    for (const totalAmount of [
      "",
      " ",
      "0.1",
      "12.5",
      "100000001",
      "-1",
      "Infinity",
      "12abc",
      "1e2",
      "0x10",
      "+10",
      "10 ",
    ]) {
      expect(calculateTaxi({ mode: "total", settings, input: { totalAmount } })).toBeNull()
    }
    expect(
      calculateTaxi({
        mode: "total",
        settings,
        input: { totalAmount: "3000", totalPersonCount: 0 },
      }),
    ).toBeNull()
  })
  it("conserves yen at every supported total-mode head count", () => {
    for (let count = 1; count <= 30; count++)
      for (const fare of [0, 1, 29, 3200, 100_000_000]) {
        const result = calculateTaxi({
          mode: "total",
          settings,
          input: { totalAmount: String(fare), totalPersonCount: count },
        })
        expect(result?.mode).toBe("total")
        if (result?.mode !== "total") throw new Error("result missing")
        expect(result.perPerson * count + result.remainder).toBe(fare)
        expect(result.remainder).toBeLessThan(count)
      }
  })
  it("rejects malformed meter and equal-surcharge text without changing its value", () => {
    const base = {
      mode: "segments",
      settings,
      input: {
        segmentMeterFare: "3200",
        segments: [{ id: "1", name: "A", distanceKm: 2, dropCount: 2 }],
      },
    }
    for (const invalid of ["12.5", "-1", "1e2", "0x10", " ", "100000001"]) {
      expect(
        calculateTaxi({ ...base, input: { ...base.input, segmentMeterFare: invalid } }),
      ).toBeNull()
      expect(
        calculateTaxi({ ...base, input: { ...base.input, segmentEqualSurcharge: invalid } }),
      ).toBeNull()
    }
    expect(calculateTaxi({ ...base, input: { ...base.input, segmentMeterFare: "" } })).toBeNull()
    expect(
      calculateTaxi({ ...base, input: { ...base.input, segmentEqualSurcharge: "" } })?.totalFare,
    ).toBe(3200)
    expect(
      calculateTaxi({ ...base, input: { ...base.input, segmentMeterFare: "0" } })?.totalFare,
    ).toBe(0)
  })
  it("rejects incomplete, duplicate or excessive segments instead of omitting people", () => {
    const base = {
      mode: "segments",
      settings,
      input: {
        segmentMeterFare: "3200",
        segments: [{ id: "1", name: "A", distanceKm: 2, dropCount: 2 }],
      },
    }
    expect(
      calculateTaxi({
        ...base,
        input: {
          ...base.input,
          segments: [...base.input.segments, { id: "2", name: "B", distanceKm: 0, dropCount: 1 }],
        },
      }),
    ).toBeNull()
    expect(
      calculateTaxi({
        ...base,
        input: { ...base.input, segments: [...base.input.segments, ...base.input.segments] },
      }),
    ).toBeNull()
    expect(
      calculateTaxi({ ...base, input: { ...base.input, segmentEqualSurcharge: "0.5" } }),
    ).toBeNull()
  })
  it("allocates multiple drop-offs and equal surcharges without overcollection", () => {
    for (const meter of [1, 3200, 99999])
      for (const surcharge of [0, 1, 103]) {
        const result = calculateTaxi({
          mode: "segments",
          settings,
          input: {
            segmentMeterFare: String(meter),
            segmentEqualSurcharge: String(surcharge),
            segments: [
              { id: "1", name: "近く", distanceKm: 1.5, dropCount: 3 },
              { id: "2", name: "遠く", distanceKm: 4.7, dropCount: 2 },
            ],
          },
        })
        if (result?.mode !== "segments") throw new Error("result missing")
        expect(result.passengers.reduce((n, p) => n + p.totalAmount, 0)).toBe(meter + surcharge)
        for (const person of result.passengers) {
          expect(person.amount).toBeGreaterThanOrEqual(0)
          expect(person.amount * person.count + person.extraYenCount).toBe(person.totalAmount)
        }
      }
  })
  it("caps discounts at zero and supports zero fare across drop-offs", () => {
    const result = calculateTaxi({
      mode: "segments",
      settings,
      input: {
        segmentInputMode: "distance",
        segments: [{ id: "1", name: "A", distanceKm: 2, dropCount: 3 }],
        modifiers: [
          {
            id: "discount",
            name: "割引",
            amount: 99999,
            type: "fixed",
            direction: "subtract",
            enabled: true,
          },
        ],
      },
    })
    expect(result?.totalFare).toBe(0)
    if (result?.mode !== "segments") throw new Error("result missing")
    expect(result.passengers[0].totalAmount).toBe(0)
  })
  const seg = (input: Record<string, unknown>) => {
    const result = calculateTaxi({ mode: "segments", settings, input })
    if (result?.mode !== "segments") throw new Error("result missing")
    return result
  }
  it("keeps the per-segment split for records saved without a split method", () => {
    // メーター 4,200円 + 均等 600円、3km で1人、さらに 4km で2人が降りる。
    const result = seg({
      segmentMeterFare: "4200",
      segmentEqualSurcharge: "600",
      segments: [
        { id: "a", name: "A", distanceKm: 3, dropCount: 1 },
        { id: "b", name: "B", distanceKm: 4, dropCount: 2 },
      ],
    })
    expect(result.splitMethod).toBe("segment")
    expect(result.passengers.map(p => p.amount)).toEqual([800, 2000])
    expect(result.passengers.reduce((n, p) => n + p.totalAmount, 0)).toBe(4800)
    expect(result.segments.map(s => s.distanceFromStart)).toEqual([3, 7])
  })
  it("splits in proportion to each rider's own distance when asked", () => {
    const segments = [
      { id: "a", name: "A", distanceKm: 5, dropCount: 1 },
      { id: "b", name: "B", distanceKm: 1, dropCount: 1 },
      { id: "c", name: "C", distanceKm: 1, dropCount: 1 },
    ]
    const old = seg({ segmentMeterFare: "3000", segments })
    expect(old.passengers.map(p => p.amount)).toEqual([714, 929, 1357])
    const fair = seg({ segmentMeterFare: "3000", segments, splitMethod: "distance" })
    expect(fair.splitMethod).toBe("distance")
    expect(fair.passengers.map(p => p.amount)).toEqual([833, 1000, 1167])
    expect(fair.passengers.reduce((n, p) => n + p.totalAmount, 0)).toBe(3000)
  })
  it("gives the extra yen to the first drop-off when the fractions are equal", () => {
    // 10km ごとに1人ずつ降りて 3,000円。負担は 333⅓・833⅓・1,833⅓ 円で、端数はどれも⅓。
    const stops = (km: number[], dropCount = 1) =>
      km.map((distanceKm, i) => ({ id: String(i), name: "", distanceKm, dropCount }))
    expect(
      seg({ segmentMeterFare: "3000", segments: stops([10, 10, 10]) }).passengers.map(
        p => p.amount,
      ),
    ).toEqual([334, 833, 1833])
    // 乗った距離の比は 1:2:3:4。100円は割り切れる。105円は 10½・21・31½・42円で、1人目と3人目の端数が等しい。
    const distance = (fare: number) =>
      seg({
        segmentMeterFare: String(fare),
        splitMethod: "distance",
        segments: stops([0.1, 0.1, 0.1, 0.1]),
      }).passengers.map(p => p.amount)
    expect(distance(100)).toEqual([10, 20, 30, 40])
    expect(distance(105)).toEqual([11, 21, 31, 42])
  })
  it("shares the equal surcharge evenly and conserves yen in the distance split", () => {
    const result = seg({
      segmentMeterFare: "4200",
      segmentEqualSurcharge: "600",
      splitMethod: "distance",
      segments: [
        { id: "a", name: "A", distanceKm: 3, dropCount: 1 },
        { id: "b", name: "B", distanceKm: 4, dropCount: 2 },
      ],
    })
    // 距離分 4,200円を 3 : 7 : 7 で分け（741.2 / 1,729.4 / 1,729.4）、均等分 200円ずつを足す。
    expect(result.passengers.map(p => p.amount)).toEqual([941, 1929])
    expect(result.passengers.reduce((n, p) => n + p.totalAmount, 0)).toBe(4800)
    for (const fare of [0, 1, 7, 999, 100_000_000]) {
      const r = seg({
        segmentMeterFare: String(fare),
        splitMethod: "distance",
        segments: [
          { id: "a", name: "A", distanceKm: 1.3, dropCount: 3 },
          { id: "b", name: "B", distanceKm: 2.9, dropCount: 2 },
          { id: "c", name: "C", distanceKm: 0.4, dropCount: 1 },
        ],
      })
      expect(r.passengers.reduce((n, p) => n + p.totalAmount, 0)).toBe(fare)
    }
  })
})
