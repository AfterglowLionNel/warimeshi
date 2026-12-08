import { z } from "zod"
import type { Segment } from "@/lib/types/taxi"
import { allocateTaxiCohorts } from "./taxi-shares"

const yen = z.number().int().min(0).max(100_000_000)
const text = z.string().max(100)
const decimalText = z.string().max(32)
export const taxiCalculationSchema = z.object({
  mode: z.enum(["total", "same", "segments"]),
  settings: z.object({
    baseKm: z.number().finite().min(0).max(10_000),
    basePrice: yen,
    perKmPrice: yen,
    extraFromKm: z.number().finite().min(0).max(10_000).optional(),
    extraPerKm: yen.optional(),
    pickupFee: yen,
  }),
  input: z.object({
    totalAmount: decimalText.default(""),
    totalPersonCount: z.number().int().min(1).max(30).default(2),
    sameDistance: decimalText.default(""),
    samePersonCount: z.number().int().min(1).max(30).default(2),
    startName: text.default(""),
    segments: z.array(z.object({
      id: z.string().min(1).max(100), name: text,
      distanceKm: z.number().finite().min(0).max(10_000),
      dropCount: z.number().int().min(1).max(99).default(1),
    })).max(30).default([]),
    nightSurcharge: z.boolean().default(false),
    modifiers: z.array(z.object({
      id: z.string().min(1).max(100), name: text,
      amount: z.number().finite().min(0).max(100_000_000),
      type: z.enum(["fixed", "percent"]), direction: z.enum(["add", "subtract"]), enabled: z.boolean(),
    })).max(30).default([]),
    segmentInputMode: z.enum(["fare", "distance"]).default("fare"),
    segmentMeterFare: decimalText.default(""),
    segmentEqualSurcharge: decimalText.default(""),
    // 区間別の割り方。segment: 区間ごとに、乗っている人で割る（従来の計算。項目が無い保存済みの記録もこちら）。
    // distance: 均等に割る加算分を除いた運賃を、各自が乗った距離に比例して分ける。
    splitMethod: z.enum(["segment", "distance"]).default("segment"),
  }),
})

export type TaxiCalculation = z.infer<typeof taxiCalculationSchema>
type SegmentShare = Segment & { riderCount: number; segmentFare: number; perPersonShare: number; distanceFromStart: number }
export type TaxiResult =
  | { mode: "total"; totalFare: number; perPerson: number; personCount: number; remainder: number }
  | { mode: "same"; totalDistance: number; totalFare: number; perPerson: number; personCount: number; remainder: number; pickupPerPerson: number }
  | { mode: "segments"; splitMethod: "segment" | "distance"; totalDistance: number; totalFare: number; pricePerKm: number; pickupPerPerson: number; equalSurcharge: number; totalPassengers: number; segments: SegmentShare[]; passengers: { id: string; name: string; amount: number; count: number; extraYenCount: number; totalAmount: number }[] }

const validYen = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 100_000_000

/** Keep the entered yen amount intact; numeric coercion must not accept exponents or whitespace. */
export const isTaxiYenText = (value: string, optional = false) =>
  (optional && value === "") || (/^\d+$/.test(value) && validYen(Number(value)))

/** One calculation for the UI and the persisted result. Invalid/incomplete inputs do not produce a payable amount. */
export function calculateTaxi(value: unknown): TaxiResult | null {
  const parsed = taxiCalculationSchema.safeParse(value)
  if (!parsed.success) return null
  const { mode, settings, input } = parsed.data
  if (mode === "total") {
    if (!isTaxiYenText(input.totalAmount)) return null
    const totalFare = Number(input.totalAmount)
    const personCount = input.totalPersonCount
    const perPerson = Math.floor(totalFare / personCount)
    return { mode, totalFare, personCount, perPerson, remainder: totalFare - perPerson * personCount }
  }

  const fromDistance = mode === "same" || input.segmentInputMode === "distance"
  const hasLongDistance = !!settings.extraFromKm || !!settings.extraPerKm
  if (fromDistance && (settings.baseKm <= 0 || (hasLongDistance && (
    settings.extraFromKm === undefined || settings.extraFromKm < settings.baseKm || settings.extraPerKm === undefined
  )))) return null
  if (fromDistance && input.modifiers.some(m => m.enabled && (m.type === "fixed" ? !Number.isInteger(m.amount) : m.amount > 1000))) return null

  const fareForDistance = (distance: number) => {
    const normalEnd = hasLongDistance ? Math.min(distance, settings.extraFromKm!) : distance
    const extraKm = hasLongDistance ? Math.max(0, distance - settings.extraFromKm!) : 0
    const base = settings.basePrice + settings.pickupFee + Math.max(0, normalEnd - settings.baseKm) * settings.perKmPrice
      + extraKm * (settings.perKmPrice + (settings.extraPerKm || 0))
    let fare = base
    for (const modifier of input.modifiers) {
      if (!modifier.enabled) continue
      const adjustment = modifier.type === "fixed" ? modifier.amount : Math.floor(base * modifier.amount / 100)
      fare += modifier.direction === "add" ? adjustment : -adjustment
    }
    if (input.nightSurcharge) fare += Math.floor(base * 0.2)
    return Math.max(0, Math.round(fare))
  }

  if (mode === "same") {
    if (!/^\d+(?:\.\d+)?$/.test(input.sameDistance)) return null
    const totalDistance = Number(input.sameDistance)
    if (!Number.isFinite(totalDistance) || totalDistance <= 0 || totalDistance > 10_000) return null
    const totalFare = fareForDistance(totalDistance)
    if (!validYen(totalFare)) return null
    const personCount = input.samePersonCount
    const perPerson = Math.floor(totalFare / personCount)
    return { mode, totalDistance, totalFare, personCount, perPerson, remainder: totalFare - perPerson * personCount, pickupPerPerson: Math.round(Math.min(settings.pickupFee, totalFare) / personCount) }
  }

  const segments = input.segments
  if (segments.length === 0 || segments.some(s => s.distanceKm <= 0) || new Set(segments.map(s => s.id)).size !== segments.length) return null
  const totalDistance = segments.reduce((n, s) => n + s.distanceKm, 0)
  const totalPassengers = segments.reduce((n, s) => n + s.dropCount, 0)
  if (totalDistance > 10_000 || totalPassengers > 990) return null
  const meter = Number(input.segmentMeterFare)
  const surcharge = Number(input.segmentEqualSurcharge)
  if (!fromDistance && (!isTaxiYenText(input.segmentMeterFare) || !isTaxiYenText(input.segmentEqualSurcharge, true))) return null
  const totalFare = fromDistance ? fareForDistance(totalDistance) : meter + surcharge
  if (!validYen(totalFare)) return null
  const equalSurcharge = Math.min(fromDistance ? settings.pickupFee : surcharge, totalFare)
  const pricePerKm = (totalFare - equalSurcharge) / totalDistance
  const pickupPerPersonRaw = equalSurcharge / totalPassengers
  let dropped = 0
  let cumulativePerPerson = 0
  let distanceFromStart = 0
  const segmentWeights: number[] = []
  const riddenKm: number[] = []
  const segmentResults = segments.map(s => {
    const riderCount = totalPassengers - dropped
    const segmentFare = s.distanceKm * pricePerKm
    const perPersonShare = segmentFare / riderCount
    cumulativePerPerson += perPersonShare
    distanceFromStart += s.distanceKm
    segmentWeights.push(cumulativePerPerson + pickupPerPersonRaw)
    riddenKm.push(distanceFromStart)
    dropped += s.dropCount
    return { ...s, riderCount, segmentFare: Math.round(segmentFare), perPersonShare: Math.round(perPersonShare), distanceFromStart }
  })
  // distance: 各自の重み = 距離分の運賃 × (自分が乗った距離 ÷ 全員の乗った距離の合計) + 均等に割る加算分。
  const totalRiddenKm = segments.reduce((n, s, i) => n + riddenKm[i] * s.dropCount, 0)
  const weights = input.splitMethod === "distance"
    ? riddenKm.map(km => (totalFare - equalSurcharge) * km / totalRiddenKm + pickupPerPersonRaw)
    : segmentWeights
  const amounts = allocateTaxiCohorts(totalFare, segments.map((s, i) => ({ count: s.dropCount, weight: weights[i] })))
  return { mode, splitMethod: input.splitMethod, totalDistance, totalFare, pricePerKm, equalSurcharge, pickupPerPerson: Math.round(pickupPerPersonRaw), totalPassengers, segments: segmentResults,
    passengers: segments.map((s, i) => ({ id: s.id, name: s.name || `降車 ${i + 1}`, ...amounts[i] })) }
}
