import type { FareSettings, Modifier, VehicleType } from "@/lib/types/taxi"
import {
  calculateTaxi,
  isTaxiYenText,
  taxiCalculationSchema,
  type TaxiCalculation,
} from "@/lib/utils/taxi-calculation"

type TaxiPresetKey = "tokyo23" | "osaka" | "nagoya"
export const TAXI_PRESETS: Record<
  TaxiPresetKey,
  { label: string; subLabel: string; settings: FareSettings }
> = {
  tokyo23: {
    label: "東京23区",
    subLabel: "1.096km 500円 + 392円/km",
    settings: { baseKm: 1.096, basePrice: 500, perKmPrice: 392, pickupFee: 420 },
  },
  osaka: {
    label: "大阪市",
    subLabel: "1km 600円 + 442円/km",
    settings: { baseKm: 1.0, basePrice: 600, perKmPrice: 442, pickupFee: 420 },
  },
  nagoya: {
    label: "名古屋市",
    subLabel: "1.013km 500円 + 429円/km",
    settings: { baseKm: 1.013, basePrice: 500, perKmPrice: 429, pickupFee: 420 },
  },
}

// 概算の入力例。実際の運賃は利用会社に合わせて編集する。
type DaikoPresetKey = "urban" | "standard"
export const DAIKO_PRESETS: Record<
  DaikoPresetKey,
  { label: string; subLabel: string; settings: FareSettings }
> = {
  urban: {
    label: "都市部 (東京近郊)",
    subLabel: "2km 2000円 + 300円/km",
    settings: {
      baseKm: 2,
      basePrice: 2000,
      perKmPrice: 300,
      extraFromKm: 10,
      extraPerKm: 100,
      pickupFee: 0,
    },
  },
  standard: {
    label: "標準・地方",
    subLabel: "2km 1500円 + 280円/km",
    settings: {
      baseKm: 2,
      basePrice: 1500,
      perKmPrice: 280,
      extraFromKm: 10,
      extraPerKm: 100,
      pickupFee: 0,
    },
  },
}

const DEFAULT_TAXI_SETTINGS: FareSettings = TAXI_PRESETS.tokyo23.settings
const DEFAULT_DAIKO_SETTINGS: FareSettings = DAIKO_PRESETS.urban.settings

// よく使うカスタム割増・割引 (タップでひな型追加)
type ModifierPreset = { name: string; amount: number; type: "fixed" | "percent" }
export const MODIFIER_PRESETS: ModifierPreset[] = [
  { name: "高速料金", amount: 1000, type: "fixed" },
  { name: "クーポン", amount: -500, type: "fixed" },
  { name: "繁忙期割増", amount: 10, type: "percent" },
  { name: "幹事割引", amount: -10, type: "percent" },
]

export type FareDraft = Record<keyof FareSettings, string>
type Adjustment = Omit<Modifier, "amount"> & { amount: string }
export type Stop = { id: string; name: string; km: string; count: number }
export type TaxiDraft = {
  // Only the copy text uses the payer. Never include this field in the saved payload.
  payee?: { id: string; name: string }
  multiple: boolean
  estimate: boolean
  vehicle: VehicleType
  settings: Record<VehicleType, FareDraft>
  meter: string
  people: number
  distance: string
  start: string
  stops: Stop[]
  extra: string
  split: "distance" | "segment"
  night: boolean
  adjustments: Adjustment[]
}

export function fareDraft(values: FareSettings): FareDraft {
  return {
    baseKm: String(values.baseKm),
    basePrice: String(values.basePrice),
    perKmPrice: String(values.perKmPrice),
    pickupFee: String(values.pickupFee),
    extraFromKm: String(values.extraFromKm ?? ""),
    extraPerKm: String(values.extraPerKm ?? ""),
  }
}

export function blankStop(id: string): Stop {
  return { id, name: "", km: "", count: 1 }
}

export function initialTaxi(): TaxiDraft {
  return {
    multiple: true,
    estimate: false,
    vehicle: "taxi",
    meter: "",
    distance: "",
    people: 2,
    settings: { taxi: fareDraft(DEFAULT_TAXI_SETTINGS), daiko: fareDraft(DEFAULT_DAIKO_SETTINGS) },
    start: "",
    stops: [blankStop("1"), blankStop("2")],
    extra: "",
    split: "segment",
    night: false,
    adjustments: [],
  }
}

export function distanceValue(value: string) {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return NaN
  const distance = Number(value)
  return distance > 0 && distance <= 10_000 ? distance : NaN
}

export function amountError(value: string) {
  return value && !isTaxiYenText(value) ? "0〜100,000,000円の整数で入力してください。" : ""
}

export function kmError(value: string) {
  return value && !distanceValue(value) ? "0より大きい距離を10,000kmまでで入力してください。" : ""
}

export function adjustmentError(mod: Adjustment) {
  if (mod.type === "percent") {
    if (!/^\d+(?:\.\d+)?$/.test(mod.amount) || Number(mod.amount) > 1000)
      return "0〜1,000%で入力してください。"
  } else if (!isTaxiYenText(mod.amount)) return "0〜100,000,000円の整数で入力してください。"
  return ""
}

export function fareErrors(draft: TaxiDraft) {
  const v = draft.settings[draft.vehicle]
  const errors: Partial<Record<keyof FareDraft, string>> = {}
  if (!distanceValue(v.baseKm))
    errors.baseKm = "初乗り距離を0より大きく、10,000km以内にしてください。"
  for (const key of ["basePrice", "perKmPrice", "pickupFee"] as const) {
    if (!isTaxiYenText(v[key])) errors[key] = "0〜100,000,000円の整数で入力してください。"
  }
  if (v.extraFromKm || v.extraPerKm) {
    if (!distanceValue(v.extraFromKm) || Number(v.extraFromKm) < Number(v.baseKm)) {
      errors.extraFromKm = "初乗り距離以上、10,000km以内にしてください。"
    }
    if (!isTaxiYenText(v.extraPerKm))
      errors.extraPerKm = "1kmあたりの割増額を整数で入力してください。"
  }
  return errors
}

function parseFare(v: FareDraft): FareSettings {
  return {
    baseKm: Number(v.baseKm),
    basePrice: Number(v.basePrice),
    perKmPrice: Number(v.perKmPrice),
    pickupFee: Number(v.pickupFee),
    ...(v.extraFromKm
      ? { extraFromKm: Number(v.extraFromKm), extraPerKm: Number(v.extraPerKm) }
      : {}),
  }
}

// Only the chosen calculation goes to the table. Hidden drafts are local and cannot block another mode.
export function taxiPayload(draft: TaxiDraft) {
  const { multiple, estimate, meter, vehicle, people } = draft
  if (
    estimate &&
    (Object.keys(fareErrors(draft)).length ||
      draft.adjustments.some(m => m.enabled && adjustmentError(m)))
  )
    return null
  const mode = multiple ? "segments" : estimate ? "same" : "total"
  const input: TaxiCalculation["input"] = {
    totalAmount: mode === "total" ? meter : "",
    totalPersonCount: mode === "total" ? people : 2,
    sameDistance: mode === "same" ? draft.distance : "",
    samePersonCount: mode === "same" ? people : 2,
    startName: multiple ? draft.start : "",
    segments: multiple
      ? draft.stops.map(s => ({
          id: s.id,
          name: s.name,
          distanceKm: distanceValue(s.km),
          dropCount: s.count,
        }))
      : [],
    nightSurcharge: estimate && draft.night,
    modifiers: estimate
      ? draft.adjustments
          .filter(m => m.enabled || !adjustmentError(m))
          .map(m => ({ ...m, amount: Number(m.amount) }))
      : [],
    segmentInputMode: multiple && estimate ? "distance" : "fare",
    segmentMeterFare: multiple && !estimate ? meter : "",
    segmentEqualSurcharge: multiple && !estimate ? draft.extra : "",
    splitMethod: multiple ? draft.split : "segment",
  }
  const settings = estimate ? parseFare(draft.settings[vehicle]) : DEFAULT_TAXI_SETTINGS
  const payload = { mode, settings, input, vehicleType: estimate ? vehicle : "taxi" } as const
  const result = calculateTaxi(payload)
  return result ? { payload, result } : null
}

export function restoreTaxi(record: Record<string, unknown>): TaxiDraft | null {
  const parsed = taxiCalculationSchema.safeParse({
    ...record,
    mode: record.mode ?? (record.input as { mode?: string } | null)?.mode,
  })
  if (!parsed.success || !calculateTaxi(parsed.data)) return null
  const { mode, input, settings } = parsed.data
  const vehicle = (record.vehicleType ?? record.vehicle_type) === "daiko" ? "daiko" : "taxi"
  const multiple = mode === "segments"
  const estimate = mode === "same" || (multiple && input.segmentInputMode === "distance")
  const initial = initialTaxi()
  return {
    ...initial,
    multiple,
    vehicle,
    estimate,
    settings: { ...initial.settings, [vehicle]: fareDraft(settings) },
    meter: multiple ? input.segmentMeterFare : input.totalAmount,
    distance: input.sameDistance,
    people: mode === "same" ? input.samePersonCount : input.totalPersonCount,
    start: input.startName,
    extra: input.segmentEqualSurcharge,
    split: input.splitMethod,
    stops: input.segments.length
      ? input.segments.map(s => ({
          id: s.id,
          name: s.name,
          km: String(s.distanceKm),
          count: s.dropCount,
        }))
      : initial.stops,
    adjustments: input.modifiers.map(mod => ({ ...mod, amount: String(mod.amount) })),
    night: input.nightSurcharge,
  }
}
