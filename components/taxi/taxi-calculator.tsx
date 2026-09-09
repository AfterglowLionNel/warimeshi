"use client"

import { calculateTaxi, isTaxiYenText, taxiCalculationSchema } from "@/lib/utils/taxi-calculation"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import type { CalculationMode, FareSettings, Modifier, Segment, SegmentInputMode, VehicleType } from "@/lib/types/taxi"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { ArrowDown, Car, ChevronDown, Info, MapPin, Minus, Moon, Plus, Settings2, Trash2, Truck } from "lucide-react"
import { toast } from "sonner"

interface TaxiCalculatorProps {
  showBackLink?: boolean
  backLinkHref?: string
  backLinkText?: string
  tableId?: string
  currentUserId?: string
  readOnly?: boolean
}

// 編集可能な計算例。現行の認可運賃・事業者料金を保証するものではない。
type TaxiPresetKey = "tokyo23" | "osaka" | "nagoya"
const TAXI_PRESETS: Record<TaxiPresetKey, { label: string; subLabel: string; settings: FareSettings }> = {
  tokyo23: {
    label: "設定例 A",
    subLabel: "1.096km 500円 + 392円/km",
    settings: { baseKm: 1.096, basePrice: 500, perKmPrice: 392, pickupFee: 420 },
  },
  osaka: {
    label: "設定例 B",
    subLabel: "1.0km 600円 + 442円/km",
    settings: { baseKm: 1.0, basePrice: 600, perKmPrice: 442, pickupFee: 420 },
  },
  nagoya: {
    label: "設定例 C",
    subLabel: "1.013km 500円 + 429円/km",
    settings: { baseKm: 1.013, basePrice: 500, perKmPrice: 429, pickupFee: 420 },
  },
}

// 代行の計算例も利用する事業者の料金へ変更する。
type DaikoPresetKey = "urban" | "standard"
const DAIKO_PRESETS: Record<DaikoPresetKey, { label: string; subLabel: string; settings: FareSettings }> = {
  urban: {
    label: "設定例 A",
    subLabel: "2km 2000円 + 300円/km",
    settings: { baseKm: 2, basePrice: 2000, perKmPrice: 300, extraFromKm: 10, extraPerKm: 100, pickupFee: 0 },
  },
  standard: {
    label: "設定例 B",
    subLabel: "2km 1500円 + 280円/km",
    settings: { baseKm: 2, basePrice: 1500, perKmPrice: 280, extraFromKm: 10, extraPerKm: 100, pickupFee: 0 },
  },
}

const DEFAULT_TAXI_SETTINGS: FareSettings = TAXI_PRESETS.tokyo23.settings
const DEFAULT_DAIKO_SETTINGS: FareSettings = DAIKO_PRESETS.urban.settings

// よく使うカスタム割増・割引 (タップでひな型追加)
type ModifierPreset = { name: string; amount: number; type: "fixed" | "percent" }
const MODIFIER_PRESETS: ModifierPreset[] = [
  { name: "高速料金", amount: 1000, type: "fixed" },
  { name: "クーポン", amount: -500, type: "fixed" },
  { name: "繁忙期割増", amount: 10, type: "percent" },
  { name: "幹事割引", amount: -10, type: "percent" },
]

const PERSON_MIN = 1
const PERSON_MAX = 30

function clampPersonCount(value: number) {
  if (!Number.isFinite(value)) return PERSON_MIN
  return Math.min(PERSON_MAX, Math.max(PERSON_MIN, Math.floor(value)))
}

function PersonStepper({
  value,
  onChange,
  ariaLabel = "人数",
}: {
  value: number
  onChange: (next: number) => void
  ariaLabel?: string
}) {
  const dec = () => onChange(clampPersonCount(value - 1))
  const inc = () => onChange(clampPersonCount(value + 1))
  return (
    <div
      className="inline-flex items-stretch overflow-hidden rounded-[14px] border border-[var(--wm-line)] bg-card"
      role="group"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        onClick={dec}
        disabled={value <= PERSON_MIN}
        className="inline-flex h-12 w-12 items-center justify-center text-[var(--wm-ink-2)] transition active:bg-[var(--wm-surface)] disabled:opacity-30"
        aria-label="減らす"
      >
        <Minus className="h-5 w-5" />
      </button>
      <div className="flex min-w-[64px] items-center justify-center border-x border-[var(--wm-line)] px-3">
        <span className="wm-num text-[20px] font-bold tabular-nums leading-none">{value}</span>
        <span className="ml-0.5 text-[12px] text-[var(--wm-ink-3)]">人</span>
      </div>
      <button
        type="button"
        onClick={inc}
        disabled={value >= PERSON_MAX}
        className="inline-flex h-12 w-12 items-center justify-center text-[var(--wm-ink-2)] transition active:bg-[var(--wm-surface)] disabled:opacity-30"
        aria-label="増やす"
      >
        <Plus className="h-5 w-5" />
      </button>
    </div>
  )
}

export function TaxiCalculator({
  showBackLink: _showBackLink = true,
  backLinkHref: _backLinkHref = "/",
  backLinkText: _backLinkText = "トップに戻る",
  tableId,
  currentUserId,
  readOnly = false,
}: TaxiCalculatorProps) {
  const [vehicleType, setVehicleType] = useState<VehicleType>("taxi")
  const [taxiSettings, setTaxiSettings] = useState<FareSettings>(DEFAULT_TAXI_SETTINGS)
  const [daikoSettings, setDaikoSettings] = useState<FareSettings>(DEFAULT_DAIKO_SETTINGS)
  const settings = vehicleType === "taxi" ? taxiSettings : daikoSettings
  const setSettings = vehicleType === "taxi" ? setTaxiSettings : setDaikoSettings

  const [modifiers, setModifiers] = useState<Modifier[]>([])
  const [nightSurcharge, setNightSurcharge] = useState(false)
  const [mode, setMode] = useState<CalculationMode>("total")
  const [totalAmount, setTotalAmount] = useState("")
  const [totalPersonCount, setTotalPersonCount] = useState(2)
  const [sameDistance, setSameDistance] = useState("")
  const [samePersonCount, setSamePersonCount] = useState(2)
  const [segments, setSegments] = useState<Segment[]>([{ id: "1", name: "", distanceKm: 0, dropCount: 1 }])
  const [startName, setStartName] = useState("")
  const [showSegmentHint, setShowSegmentHint] = useState(true)
  // 区間別の入力方式: 主はメーター金額入力 (fare)、副は料金設定計算 (distance)
  const [segmentInputMode, setSegmentInputMode] = useState<SegmentInputMode>("fare")
  const [segmentMeterFare, setSegmentMeterFare] = useState("")
  // 「高速料金など、全員で均等に頭割りしたい固定額」(任意)
  const [segmentEqualSurcharge, setSegmentEqualSurcharge] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [recordReady, setRecordReady] = useState(!tableId)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [showLongDistanceSettings, setShowLongDistanceSettings] = useState(false)
  const [expandedSegments, setExpandedSegments] = useState<Set<string>>(new Set())
  const lastRemoteId = useRef<string | null>(null)
  const addModifierButton = useRef<HTMLButtonElement>(null)
  const addSegmentButton = useRef<HTMLButtonElement>(null)
  const removedModifierId = useRef<string | null>(null)
  const fieldId = useId()
  const totalAmountInvalid = totalAmount !== "" && !isTaxiYenText(totalAmount)
  const segmentMeterFareInvalid = segmentMeterFare !== "" && !isTaxiYenText(segmentMeterFare)
  const segmentEqualSurchargeInvalid = !isTaxiYenText(segmentEqualSurcharge, true)
  const fareInputInvalid = mode === "total" ? totalAmountInvalid
    : mode === "segments" && segmentInputMode === "fare" && (segmentMeterFareInvalid || segmentEqualSurchargeInvalid)

  const applyRecord = useCallback((data: Record<string, unknown>) => {
    const parsed = taxiCalculationSchema.safeParse(data)
    if (!parsed.success || typeof data.id !== "string") throw new Error("保存済みの計算形式を確認できません")
    const { settings: savedSettings, input, mode: savedMode } = parsed.data
    if (data.vehicleType === "daiko") { setVehicleType("daiko"); setDaikoSettings(savedSettings) }
    else { setVehicleType("taxi"); setTaxiSettings(savedSettings) }
    setStartName(input.startName)
    setTotalAmount(input.totalAmount)
    setTotalPersonCount(input.totalPersonCount)
    setSameDistance(input.sameDistance)
    setSamePersonCount(input.samePersonCount)
    setSegments(input.segments.length ? input.segments : [{ id: "1", name: "", distanceKm: 0, dropCount: 1 }])
    setMode(savedMode)
    setNightSurcharge(input.nightSurcharge)
    setModifiers(input.modifiers)
    setSegmentInputMode(input.segmentInputMode)
    setSegmentMeterFare(input.segmentMeterFare)
    setSegmentEqualSurcharge(input.segmentEqualSurcharge)
    lastRemoteId.current = data.id
  }, [])

  const fetchLatestRecord = useCallback(async () => {
    if (!tableId) return
    setSaveError(null)
    try {
      const res = await fetch(`/api/taxi-records?tableId=${tableId}`, { signal: AbortSignal.timeout(15000) })
      if (!res.ok) throw new Error("保存した計算を読み込めません")
      const json = await res.json() as { data?: Record<string, unknown> }
      if (json.data) applyRecord(json.data)
      setRecordReady(true)
    } catch { setSaveError("保存した計算を読み込めません。通信を確認して再試行してください。") }
  }, [tableId, applyRecord])

  useEffect(() => { void fetchLatestRecord() }, [fetchLatestRecord])

  const updateSetting = (key: keyof FareSettings, raw: string, parser: (v: string) => number) => {
    const parsed = raw === "" ? Number.NaN : parser(raw)
    setSettings({ ...settings, [key]: parsed } as FareSettings)
  }

  const addModifier = () => {
    setModifiers((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: "", amount: 0, type: "fixed", direction: "add", enabled: true },
    ])
  }
  const addModifierFromPreset = (preset: ModifierPreset) => {
    setModifiers((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: preset.name,
        amount: Math.abs(preset.amount),
        type: preset.type,
        direction: preset.amount < 0 ? "subtract" : "add",
        enabled: true,
      },
    ])
  }
  const updateModifier = (id: string, updates: Partial<Modifier>) =>
    setModifiers((prev) => prev.map((m) => (m.id === id ? { ...m, ...updates } : m)))
  const removeModifier = (id: string) => {
    removedModifierId.current = id
    setModifiers((prev) => prev.filter((m) => m.id !== id))
  }

  // 表示用: 符号付き金額。direction が subtract なら負数を返す。
  const signedAmountValue = (mod: Modifier): string => {
    if (Number.isNaN(mod.amount)) return ""
    const signed = mod.direction === "subtract" ? -mod.amount : mod.amount
    return String(signed)
  }
  const setSignedAmount = (id: string, raw: string) => {
    if (raw === "" || raw === "-" || raw === "+") {
      updateModifier(id, { amount: Number.NaN })
      return
    }
    const v = Number.parseFloat(raw)
    if (!Number.isFinite(v)) return
    if (v < 0) {
      updateModifier(id, { amount: -v, direction: "subtract" })
    } else {
      updateModifier(id, { amount: v, direction: "add" })
    }
  }

  const addSegment = () => setSegments((prev) => prev.length >= 30 ? prev : [...prev, { id: Date.now().toString(), name: "", distanceKm: 0, dropCount: 1 }])
  const updateSegment = (id: string, updates: Partial<Segment>) =>
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, ...updates } : s)))
  const removeSegment = (id: string) => {
    if (segments.length <= 1) return
    setSegments((prev) => prev.filter((s) => s.id !== id))
    // Wait for the add button to become enabled when deleting from the 30-segment limit.
    requestAnimationFrame(() => addSegmentButton.current?.focus())
  }

  const hasLongDistance = (settings.extraFromKm !== undefined && !Number.isNaN(settings.extraFromKm) && settings.extraFromKm > 0) ||
    (settings.extraPerKm !== undefined && !Number.isNaN(settings.extraPerKm) && settings.extraPerKm > 0)

  // 料金設定が必要なモード: 距離(same) と 区間別かつ料金設定計算
  const requiresFareSettings = mode === "same" || (mode === "segments" && segmentInputMode === "distance")
  const settingsInvalid = !requiresFareSettings
    ? false
    : (
      // 基本パラメータ: baseKm > 0, その他 >= 0
      (settings.baseKm === undefined || Number.isNaN(settings.baseKm) || settings.baseKm <= 0) ||
      [settings.basePrice, settings.perKmPrice, settings.pickupFee].some(
        (v) => v === undefined || Number.isNaN(v) || v < 0,
      ) ||
      // 長距離設定: 片方のみ入力は不可
      (hasLongDistance && (
        settings.extraFromKm === undefined || Number.isNaN(settings.extraFromKm) || settings.extraFromKm <= 0 ||
        settings.extraPerKm === undefined || Number.isNaN(settings.extraPerKm) || settings.extraPerKm < 0
      )) ||
      // 長距離閾値は初乗り距離以上であること
      (hasLongDistance && settings.extraFromKm !== undefined && !Number.isNaN(settings.extraFromKm) &&
        settings.extraFromKm < (settings.baseKm || 0))
    )

  const results = useMemo(() => calculateTaxi({ mode, settings,
    input: { totalAmount, totalPersonCount, sameDistance, samePersonCount, segments, startName, nightSurcharge, modifiers, segmentInputMode, segmentMeterFare, segmentEqualSurcharge },
  }), [mode, settings, totalAmount, totalPersonCount, sameDistance, samePersonCount, segments, startName, nightSurcharge, modifiers, segmentInputMode, segmentMeterFare, segmentEqualSurcharge])

  const saveTaxi = async () => {
    if (!results || !tableId || !currentUserId || isSaving || !recordReady || readOnly) return
    setIsSaving(true)
    setSaveError(null)
    try {
      const payload = { tableId, vehicleType, mode, settings, baseRevision: lastRemoteId.current,
        input: { totalAmount, totalPersonCount, sameDistance, samePersonCount, segments, startName, mode, vehicleType, nightSurcharge, modifiers, segmentInputMode, segmentMeterFare, segmentEqualSurcharge }, result: results }
      const res = await fetch("/api/taxi-records", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15000) })
      const json = await res.json().catch(() => null) as { error?: string; data?: { id?: string } } | null
      if (!res.ok) {
        setSaveError(typeof json?.error === "string" ? json.error : "保存結果を確認できません。入力は保持しています。通信が戻ったら保存済みの内容を確認してください。")
        return
      }
      if (!json?.data?.id) throw new Error("Save response is incomplete")
      lastRemoteId.current = json.data.id
      toast.success("タクシーの計算を共有しました")
    } catch (error) {
      setSaveError(error instanceof Error && error.name === "TimeoutError"
        ? "保存の応答がありません。入力は保持しています。時間をおいて保存済みの内容を確認してください。"
        : "保存結果を確認できません。入力は保持しています。通信が戻ったら保存済みの内容を確認してください。")
    }
    finally { setIsSaving(false) }
  }
  if (tableId && !recordReady) return <div className="space-y-3"><p role={saveError ? "alert" : "status"}>{saveError || "保存した計算を読み込み中…"}</p>{saveError && <Button onClick={fetchLatestRecord}>再試行</Button>}</div>

  return (
    <div className="space-y-3">
      {tableId && <div className="space-y-3 rounded-xl border bg-card p-4"><p className="text-sm">{readOnly ? "アーカイブ済みのため保存内容を閲覧しています。計算を変更しても共有内容には保存されません。" : "入力を変更したら「この計算を共有」でグループに保存します。"}</p><div className="flex flex-wrap gap-2"><Button onClick={saveTaxi} disabled={!results || isSaving || readOnly}>{isSaving ? "保存中…" : "この計算を共有"}</Button><Button variant="outline" onClick={fetchLatestRecord} disabled={isSaving}>保存済みを読み込む（入力を置換）</Button></div>{saveError && <p role="alert" className="text-sm text-destructive">{saveError}</p>}</div>}
      {/* モードタブ */}
      <div className="wm-tabs">
        <button
          type="button"
          className={`wm-tab ${mode === "total" ? "is-active" : ""}`}
          onClick={() => setMode("total")}
          aria-pressed={mode === "total"}
        >
          金額
        </button>
        <button
          type="button"
          className={`wm-tab ${mode === "same" ? "is-active" : ""}`}
          onClick={() => setMode("same")}
          aria-pressed={mode === "same"}
        >
          距離
        </button>
        <button
          type="button"
          onClick={() => setMode("segments")}
          aria-pressed={mode === "segments"}
          className={`relative flex-1 rounded-[9px] px-2.5 py-2 text-[13px] font-bold transition ${
            mode === "segments"
              ? "bg-[var(--wm-accent)] text-white shadow-[var(--wm-shadow-1)]"
              : "border border-[var(--wm-accent)]/40 bg-[var(--wm-accent-soft)] text-[var(--wm-accent-pressed)] hover:bg-[var(--wm-accent-soft)]/80"
          }`}
        >
          <span className="inline-flex flex-col items-center gap-0.5 min-[480px]:flex-row min-[480px]:gap-1.5">
            <span className="whitespace-nowrap">区間別</span>
            <span
              className={`inline-flex items-center whitespace-nowrap rounded-full px-1.5 py-[1px] text-[9.5px] font-extrabold tracking-wider ${
                mode === "segments"
                  ? "bg-white/25 text-white"
                  : "bg-[var(--wm-accent)] text-white"
              }`}
            >
              おすすめ
            </span>
          </span>
        </button>
      </div>
      {mode !== "segments" && (
        <p className="-mt-1 px-1 text-[11px] leading-relaxed text-[var(--wm-ink-3)]">
          途中で降りる人がいる飲み会帰りなら <strong className="text-[var(--wm-accent-pressed)]">区間別</strong> が公平でおすすめ。メーター金額をそのまま入れて距離で按分できます。
        </p>
      )}

      {/* メイン入力カード */}
      {mode === "total" && (
        <div className="wm-card p-4 space-y-4">
          <div>
            <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">メーター金額</Label>
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[22px] font-semibold text-[var(--wm-ink-3)]">¥</span>
              <Input aria-label="合計金額（円）"
                type="text"
                inputMode="numeric"
                aria-invalid={totalAmountInvalid}
                aria-describedby={`${fieldId}-total-help`}
                placeholder="3200"
                className="wm-num h-14 pl-10 pr-4 text-right text-[26px] font-bold placeholder:text-[var(--wm-ink-4)] placeholder:font-normal"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
              />
            </div>
            <p id={`${fieldId}-total-help`} role={totalAmountInvalid ? "alert" : undefined} className={`mt-1.5 text-xs ${totalAmountInvalid ? "text-destructive" : "text-[var(--wm-ink-3)]"}`}>
              0〜100,000,000円の整数で入力してください。
            </p>
          </div>
          <div className="flex items-center justify-between">
            <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">人数</Label>
            <PersonStepper value={totalPersonCount} onChange={setTotalPersonCount} />
          </div>
        </div>
      )}

      {mode === "same" && (
        <div className="wm-card p-4 space-y-4">
          <div>
            <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">距離 (km)</Label>
            <Input aria-label="乗車距離（km）"
              type="number"
              step="0.1"
              min="0"
              inputMode="decimal"
              className="wm-num mt-1.5 h-14 text-right text-[24px] font-bold placeholder:text-[var(--wm-ink-4)] placeholder:font-normal"
              placeholder="5.0"
              value={sameDistance}
              onChange={(e) => setSameDistance(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between">
            <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">人数</Label>
            <PersonStepper value={samePersonCount} onChange={setSamePersonCount} />
          </div>
        </div>
      )}

      {mode === "segments" && (
        <div className="wm-card p-4 space-y-3">
          {/* 入力方式の小タブ: メーター金額按分 (主) / 料金設定計算 (副) */}
          <div className="wm-tabs">
            <button
              type="button"
              className={`wm-tab ${segmentInputMode === "fare" ? "is-active" : ""}`}
              onClick={() => setSegmentInputMode("fare")}
              aria-pressed={segmentInputMode === "fare"}
            >
              メーター金額から
            </button>
            <button
              type="button"
              className={`wm-tab ${segmentInputMode === "distance" ? "is-active" : ""}`}
              onClick={() => setSegmentInputMode("distance")}
              aria-pressed={segmentInputMode === "distance"}
            >
              料金設定から
            </button>
          </div>

          {/* 使い方ヒント */}
          {showSegmentHint && (
            <div className="rounded-[12px] bg-[var(--wm-accent-soft)] p-3 text-[12px] leading-relaxed text-[var(--wm-accent-pressed)]">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="font-semibold">使い方</div>
                  {segmentInputMode === "fare" ? (
                    <>
                      <div>
                        降りる時にメーターに出た合計金額と、各区間のだいたいの距離を入れてください。
                        距離比 × 区間ごとの乗車人数で1人あたりを自動で按分します。料金設定の入力は不要です。
                      </div>
                      <div className="mt-1.5 rounded-[8px] bg-white/60 p-2 text-[11px] text-[var(--wm-ink-2)]">
                        例: メーター ¥3,200 / 居酒屋 → <span className="font-semibold">たかしの家 (2km)</span> → <span className="font-semibold">ゆうきのアパート (3km)</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        出発地点を入力して、降りる順に「次の停留所」と「そこまでの距離」を追加します。
                        距離と料金設定 (初乗り・加算単価) から運賃を推定して按分します。
                      </div>
                      <div className="mt-1.5 rounded-[8px] bg-white/60 p-2 text-[11px] text-[var(--wm-ink-2)]">
                        例: 居酒屋 → <span className="font-semibold">たかしの家 (2km)</span> → <span className="font-semibold">ゆうきのアパート (3km)</span>
                      </div>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowSegmentHint(false)}
                  className="shrink-0 text-[var(--wm-accent-pressed)]/60 hover:text-[var(--wm-accent-pressed)]"
                  aria-label="ヒントを閉じる"
                >
                  <Minus className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* 金額モード: メーター金額 + 全員均等加算 */}
          {segmentInputMode === "fare" && (
            <div className="space-y-2.5 rounded-[14px] border border-[var(--wm-line)] bg-card p-3">
              <div>
                <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">メーター金額</Label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[22px] font-semibold text-[var(--wm-ink-3)]">¥</span>
                  <Input aria-label="メーター総額（円）"
                    type="text"
                    inputMode="numeric"
                    aria-invalid={segmentMeterFareInvalid}
                    aria-describedby={`${fieldId}-meter-help`}
                    placeholder="3200"
                    className="wm-num h-14 pl-10 pr-4 text-right text-[26px] font-bold placeholder:text-[var(--wm-ink-4)] placeholder:font-normal"
                    value={segmentMeterFare}
                    onChange={(e) => setSegmentMeterFare(e.target.value)}
                  />
                </div>
                <p id={`${fieldId}-meter-help`} role={segmentMeterFareInvalid ? "alert" : undefined} className={`mt-1.5 text-xs ${segmentMeterFareInvalid ? "text-destructive" : "text-[var(--wm-ink-3)]"}`}>
                  0〜100,000,000円の整数で入力してください。
                </p>
              </div>
              <div>
                <Label className="text-[11px] font-semibold text-[var(--wm-ink-3)]">
                  全員で均等に頭割りする固定額 <span className="font-normal">(任意・高速料金など)</span>
                </Label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] font-semibold text-[var(--wm-ink-3)]">¥</span>
                  <Input aria-label="均等に加算する料金（円）"
                    type="text"
                    inputMode="numeric"
                    aria-invalid={segmentEqualSurchargeInvalid}
                    aria-describedby={`${fieldId}-surcharge-help`}
                    placeholder="0"
                    className="wm-num h-10 pl-8 pr-3 text-right text-[14px] font-semibold placeholder:text-[var(--wm-ink-4)] placeholder:font-normal"
                    value={segmentEqualSurcharge}
                    onChange={(e) => setSegmentEqualSurcharge(e.target.value)}
                  />
                </div>
                <p id={`${fieldId}-surcharge-help`} role={segmentEqualSurchargeInvalid ? "alert" : undefined} className={`mt-1.5 text-xs ${segmentEqualSurchargeInvalid ? "text-destructive" : "text-[var(--wm-ink-3)]"}`}>
                  追加する場合は0〜100,000,000円の整数で入力してください。
                </p>
                <p className="mt-1 text-[10.5px] text-[var(--wm-ink-3)]">
                  入れた額はメーター金額に加算され、距離按分とは別に乗車人数で頭割りされます。
                </p>
              </div>
            </div>
          )}

          {/* 出発地点 */}
          <div className="rounded-[14px] border border-dashed border-[var(--wm-line-strong)] bg-[var(--wm-surface)]/40 p-3">
            <div className="flex items-center gap-2">
              <span
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                style={{ background: "var(--wm-success, #10b981)", color: "#fff" }}
              >
                <MapPin className="h-3.5 w-3.5" />
              </span>
              <div className="flex-1">
                <Label className="text-[11px] font-semibold text-[var(--wm-ink-3)]">出発地点</Label>
                <Input aria-label="出発地（任意）"
                  placeholder="例: 居酒屋・駅前 (任意)"
                  className="h-9 border-0 bg-transparent px-0 text-[13.5px] focus-visible:ring-0"
                  value={startName}
                  onChange={(e) => setStartName(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="space-y-0">
            {segments.map((seg, index) => {
              const isLast = index === segments.length - 1
              const stopLabel = index === 0 ? "最初に降りる人・地点" : `${index + 1}番目に降りる人・地点`
              const prevName = index === 0
                ? (startName.trim() || "出発地")
                : (segments[index - 1].name.trim() || `${index}番目の地点`)
              const namePlaceholders = ["例: たかしの家", "例: ゆうきのアパート", "例: みゆきの自宅", "例: 自分の家"]
              const namePlaceholder = namePlaceholders[index] ?? "降りる人・地点 (任意)"
              return (
                <div key={seg.id}>
                  {/* コネクタ: 前の地点 → この降車地までの距離 */}
                  <div className="relative my-2 ml-3 flex items-center gap-2 pl-3 border-l-2 border-dashed border-[var(--wm-line-strong)] py-1">
                    <ArrowDown className="h-3.5 w-3.5 shrink-0 text-[var(--wm-ink-3)]" />
                    <Label className="text-[11px] font-medium text-[var(--wm-ink-3)] shrink-0">
                      <span className="truncate">{prevName}</span>
                      <span className="mx-1">→</span>
                      <span>距離</span>
                    </Label>
                    <div className="relative flex-1">
                      <Input aria-label={`${index + 1}番目の区間の距離（km）`}
                        type="number"
                        step="0.1"
                        min="0"
                        inputMode="decimal"
                        placeholder="例: 2.5"
                        className="wm-num h-10 pr-9 text-right text-[15px] font-semibold placeholder:text-[var(--wm-ink-4)] placeholder:font-normal"
                        value={seg.distanceKm || ""}
                        onChange={(e) =>
                          updateSegment(seg.id, { distanceKm: e.target.value === "" ? 0 : Number.parseFloat(e.target.value) })
                        }
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-[var(--wm-ink-3)]">km</span>
                    </div>
                  </div>

                  {/* 降車地カード */}
                  <div className="rounded-[14px] border border-[var(--wm-line)] bg-card p-3 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                        style={{ background: isLast ? "var(--wm-accent)" : "var(--wm-ink-3)" }}
                      >
                        {index + 1}
                      </span>
                      <div className="flex-1">
                        <Label className="text-[11px] font-semibold text-[var(--wm-ink-3)]">{stopLabel}</Label>
                        <Input aria-label={`${index + 1}番目の降車地・名前（任意）`}
                          placeholder={namePlaceholder}
                          className="h-9 border-0 bg-transparent px-0 text-[13.5px] focus-visible:ring-0"
                          value={seg.name}
                          onChange={(e) => updateSegment(seg.id, { name: e.target.value })}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeSegment(seg.id)}
                        disabled={segments.length === 1}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--wm-ink-3)] transition active:bg-[var(--wm-surface)] active:text-destructive disabled:opacity-30"
                        aria-label={`${index + 1}番目の区間${seg.name ? `「${seg.name}」` : ""}を削除`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] text-[var(--wm-ink-3)]">ここで降りる人数</Label>
                      <PersonStepper
                        value={Math.max(1, seg.dropCount || 1)}
                        onChange={(n) => updateSegment(seg.id, { dropCount: clampPersonCount(n) })}
                        ariaLabel={`${index + 1}番目の区間で降りる人数`}
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <Button ref={addSegmentButton} variant="outline" size="sm" onClick={addSegment} disabled={segments.length >= 30} className="w-full bg-card h-11 mt-3">
            <Plus className="mr-1 h-4 w-4" />
            次の降車地を追加
          </Button>

          {!showSegmentHint && (
            <button
              type="button"
              onClick={() => setShowSegmentHint(true)}
              className="flex w-full items-center justify-center gap-1 text-[11px] text-[var(--wm-ink-3)] hover:text-[var(--wm-ink-2)]"
            >
              <Info className="h-3 w-3" />
              使い方を表示
            </button>
          )}
        </div>
      )}

      {!results && !fareInputInvalid && (totalAmount || sameDistance || segmentMeterFare || segments.some(s => s.distanceKm > 0)) && <p role="status" className="rounded-lg border p-3 text-sm">入力を確認してください。金額は1億円以内の整数、距離は0より大きい数値で入力します。区間別では、各区間の距離と降車人数が必要です。</p>}
      {/* 結果カード */}
      {results && (
        <>
          <div
            className="rounded-2xl p-5"
            style={{ background: "var(--wm-ink)", color: "#fff" }}
          >
            <div className="flex flex-col gap-4 min-[640px]:flex-row min-[640px]:items-start min-[640px]:justify-between">
              <div className="min-w-0 shrink-0">
                <div className="text-[11px] font-semibold tracking-[.1em] opacity-60">
                  {results.mode === "total"
                    ? "合計料金"
                    : `合計料金 (${results.totalDistance.toFixed(1)} km)`}
                </div>
                <div className="wm-num mt-1 text-[30px] font-bold leading-none tracking-tight">
                  ¥{results.totalFare.toLocaleString()}
                </div>
              </div>
              {(results.mode === "total" || results.mode === "same") && (
                <div className="min-w-0 min-[640px]:text-right">
                  <div className="text-[11px] font-semibold tracking-[.1em] opacity-60">
                    1人あたり
                  </div>
                  <div className="wm-num mt-1 flex flex-wrap items-baseline gap-x-1 text-[22px] font-bold min-[640px]:justify-end">
                    ¥{results.perPerson.toLocaleString()}
                    {results.remainder > 0 && (
                      <span className="ml-0.5 text-[12px] font-medium opacity-70">
                        〜¥{(results.perPerson + 1).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {(results.mode === "total" || results.mode === "same") && results.remainder > 0 && (
              <div className="mt-3 rounded-[10px] bg-white/[0.06] p-2.5 text-[11px] opacity-80">
                端数: {results.remainder} 人が +1 円 ({results.personCount - results.remainder}人 ¥{results.perPerson.toLocaleString()} / {results.remainder}人 ¥{(results.perPerson + 1).toLocaleString()})
              </div>
            )}

            {results.mode === "segments" && (
              <div className="mt-3.5 flex items-center justify-between text-[11px] opacity-70">
                <span>{results.totalPassengers}人乗車</span>
                <span className="wm-num">
                  距離単価 ¥{Math.round(results.pricePerKm).toLocaleString()}/km
                </span>
              </div>
            )}
          </div>

          {/* segments モード: 降りる順番タイムライン */}
          {results.mode === "segments" && (
            <div className="wm-card p-4">
              <h3 className="wm-h3 mb-3 text-[14px] font-semibold">降りる順番</h3>
              <div className="relative pl-8">
                <div
                  className="absolute left-[11px] top-3 bottom-3 w-[2px]"
                  style={{ background: "var(--wm-line-strong)" }}
                />
                {/* 出発地点 */}
                <div className="relative pb-3">
                  <span
                    className="absolute -left-[28px] top-1.5 inline-flex h-[20px] w-[20px] items-center justify-center rounded-full text-white"
                    style={{ background: "var(--wm-success, #10b981)" }}
                  >
                    <MapPin className="h-3 w-3" />
                  </span>
                  <div className="rounded-[12px] border border-dashed border-[var(--wm-line)] bg-[var(--wm-surface)]/40 px-3 py-2 text-[12.5px] text-[var(--wm-ink-2)]">
                    <span className="font-medium">出発: {startName || "—"}</span>
                  </div>
                </div>
                {results.segments.map((seg, index) => {
                  const isExpanded = expandedSegments.has(seg.id)
                  const passenger = results.passengers[index]
                  const isLast = index === results.segments.length - 1
                  const toggleExpand = () => {
                    setExpandedSegments((prev) => {
                      const next = new Set(prev)
                      if (next.has(seg.id)) next.delete(seg.id)
                      else next.add(seg.id)
                      return next
                    })
                  }
                  return (
                    <div key={seg.id} className="relative pb-3 last:pb-0">
                      <span
                        className="absolute -left-[28px] top-1.5 inline-flex h-[20px] w-[20px] items-center justify-center rounded-full text-[10px] font-bold text-white"
                        style={{
                          background: isLast ? "var(--wm-accent)" : "var(--wm-ink-3)",
                          border: isLast ? "none" : "2px solid var(--wm-card)",
                          boxShadow: !isLast ? "0 0 0 2px var(--wm-line-strong)" : undefined,
                        }}
                      >
                        {index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={toggleExpand}
                        aria-expanded={isExpanded}
                        className="block w-full rounded-[12px] border border-[var(--wm-line)] bg-card px-3 py-2.5 text-left transition active:bg-[var(--wm-surface)]/50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13.5px] font-medium">
                              {seg.name || `降車 ${index + 1}`}
                              {(passenger?.count ?? 1) > 1 && (
                                <span className="ml-1 text-[11px] text-[var(--wm-ink-3)]">
                                  ×{passenger.count}人
                                </span>
                              )}
                            </div>
                            <div className="wm-num mt-0.5 text-[11px] text-[var(--wm-ink-3)]">
                              {seg.distanceKm.toFixed(1)} km · {seg.riderCount}人乗車
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="wm-num text-[15px] font-bold text-[var(--wm-accent)]">
                              ¥{(passenger?.amount ?? 0).toLocaleString()}{!!passenger?.extraYenCount && <span className="block text-sm font-normal">うち{passenger.extraYenCount}人は +1円</span>}
                            </div>
                            <div className="text-[10px] text-[var(--wm-ink-3)]">/人</div>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-2.5 space-y-1 rounded-[10px] bg-[var(--wm-surface)] p-2.5 text-[11px]">
                            <div className="font-semibold text-foreground">区間ごとの概算</div><p>途中の表示は四捨五入しています。実際の支払いは全区間を合算してから1円ずつ配分します。</p>
                            <div className="text-[var(--wm-ink-3)]">
                              区間料金 = 距離 × km 単価
                            </div>
                            <div className="wm-num text-foreground">
                              = {seg.distanceKm.toFixed(1)} km × ¥{Math.round(results.pricePerKm).toLocaleString()}/km ≈ ¥{seg.segmentFare.toLocaleString()}
                            </div>
                            <div className="text-[var(--wm-ink-3)] mt-1">
                              距離按分 ÷ 乗車人数
                            </div>
                            <div className="wm-num text-foreground">
                              ≈ ¥{seg.segmentFare.toLocaleString()} ÷ {seg.riderCount}人 ≈ ¥{seg.perPersonShare.toLocaleString()}
                            </div>
                            {results.pickupPerPerson > 0 && (
                              <div className="text-[var(--wm-ink-3)] mt-1">
                                + 均等加算分（概算）≈ ¥{results.pickupPerPerson.toLocaleString()}/人
                              </div>
                            )}
                            <div className="mt-1.5 border-t border-[var(--wm-line)] pt-1.5 text-[var(--wm-ink-3)]">
                              この地点で降りる人の支払い (1人あたり)
                            </div>
                            <div className="wm-num font-bold text-foreground">
                              = ¥{(passenger?.amount ?? 0).toLocaleString()}{!!passenger?.extraYenCount && <span className="block text-sm font-normal">うち{passenger.extraYenCount}人は +1円</span>}
                            </div>
                          </div>
                        )}
                      </button>
                    </div>
                  )
                })}
              </div>

              {results.equalSurcharge > 0 && (
                <div className="mt-3 rounded-[10px] bg-[var(--wm-surface)] p-2.5 text-[11px] text-[var(--wm-ink-2)]">
                  均等加算分 ¥{results.equalSurcharge.toLocaleString()} を {results.totalPassengers}人で均等分割
                  (1人あたり 約¥{results.pickupPerPerson.toLocaleString()})
                </div>
              )}

              <div className="mt-3 flex items-center justify-between border-t border-[var(--wm-line)] pt-2.5 text-[12px]">
                <span className="text-[var(--wm-ink-3)]">支払合計 ({results.totalPassengers}人)</span>
                <span className="wm-num font-semibold">
                  ¥{results.passengers.reduce((sum, p) => sum + p.totalAmount, 0).toLocaleString()}
                  {results.passengers.reduce((sum, p) => sum + p.totalAmount, 0) === results.totalFare && (
                    <span className="ml-1 text-[var(--wm-success)]">✓</span>
                  )}
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {/* クイックオプション: 料金設定で計算するモード (距離 / 区間別×料金設定) のみ */}
      {requiresFareSettings && (
        <div className="wm-card p-3">
          <button
            type="button"
            onClick={() => setNightSurcharge((v) => !v)}
            className={`flex w-full items-center justify-between rounded-[12px] px-3 py-3 text-left transition ${
              nightSurcharge ? "bg-[var(--wm-accent-soft)]" : "bg-transparent active:bg-[var(--wm-surface)]"
            }`}
            aria-pressed={nightSurcharge}
            aria-label="深夜割増を切り替え"
          >
            <span className="flex items-center gap-2">
              <Moon className={`h-4 w-4 ${nightSurcharge ? "text-[var(--wm-accent-pressed)]" : "text-[var(--wm-ink-3)]"}`} />
              <span className="text-[13.5px] font-semibold">深夜割増 +20%</span>
              <span className="text-[11px] text-[var(--wm-ink-3)]">22:00–05:00</span>
            </span>
            {/* 視覚的なスイッチ (button ではない div - 親 button との二重発火防止) */}
            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                nightSurcharge ? "bg-[var(--wm-accent)]" : "bg-[var(--wm-line-strong)]"
              }`}
            >
              <span
                className={`absolute top-0.5 inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                  nightSurcharge ? "translate-x-[18px]" : "translate-x-0.5"
                }`}
              />
            </span>
          </button>
        </div>
      )}

      {/* 詳細設定 (折りたたみ) */}
      <Collapsible open={showAdvanced} onOpenChange={setShowAdvanced}>
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex w-full items-center justify-between rounded-[14px] border border-[var(--wm-line)] bg-card px-4 py-3 text-left transition active:bg-[var(--wm-surface)]"
          >
            <span className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--wm-ink-2)]">
              <Settings2 className="h-4 w-4" />
              詳細設定
              {!requiresFareSettings && (
                <span className="ml-1 text-[11px] font-normal text-[var(--wm-ink-3)]">(金額入力では未使用)</span>
              )}
            </span>
            <ChevronDown className={`h-4 w-4 text-[var(--wm-ink-3)] transition-transform ${showAdvanced ? "rotate-180" : ""}`} />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-3 pt-3">
          {/* 車種切替 */}
          {requiresFareSettings && (
            <div className="wm-tabs">
              <button
                type="button"
                className={`wm-tab ${vehicleType === "taxi" ? "is-active" : ""}`}
                onClick={() => setVehicleType("taxi")}
              >
                <Car className="mr-1.5 inline-block h-3.5 w-3.5" />
                タクシー
              </button>
              <button
                type="button"
                className={`wm-tab ${vehicleType === "daiko" ? "is-active" : ""}`}
                onClick={() => setVehicleType("daiko")}
              >
                <Truck className="mr-1.5 inline-block h-3.5 w-3.5" />
                運転代行
              </button>
            </div>
          )}

          {/* 料金設定 */}
          {requiresFareSettings && (
            <div className="wm-card p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="wm-h3 text-[14px] font-semibold">料金設定</h3>
                <span className="wm-meta">{vehicleType === "taxi" ? "タクシー" : "運転代行"}</span>
              </div>

              {/* 料金設定の例 */}
              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold text-[var(--wm-ink-3)]">
                  料金設定の例
                </Label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {vehicleType === "taxi"
                    ? Object.entries(TAXI_PRESETS).map(([key, p]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSettings(p.settings as FareSettings)}
                          className="rounded-[10px] border border-[var(--wm-line)] bg-card px-2.5 py-2 text-left transition hover:border-[var(--wm-accent)]/40 hover:bg-[var(--wm-surface)]/60"
                        >
                          <div className="text-[12px] font-bold leading-tight">{p.label}</div>
                          <div className="wm-num mt-0.5 text-[10px] text-[var(--wm-ink-3)]">{p.subLabel}</div>
                        </button>
                      ))
                    : Object.entries(DAIKO_PRESETS).map(([key, p]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSettings(p.settings as FareSettings)}
                          className="rounded-[10px] border border-[var(--wm-line)] bg-card px-2.5 py-2 text-left transition hover:border-[var(--wm-accent)]/40 hover:bg-[var(--wm-surface)]/60"
                        >
                          <div className="text-[12px] font-bold leading-tight">{p.label}</div>
                          <div className="wm-num mt-0.5 text-[10px] text-[var(--wm-ink-3)]">{p.subLabel}</div>
                        </button>
                      ))}
                </div>
                <p className="text-[10.5px] text-[var(--wm-ink-3)]">
                  下の数値は計算例です。現行の運賃ではありません。利用する事業者の料金に変更してください。信号待ち等の時間加算は含まないため、精算には実際のメーター金額を使います。
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">
                    初乗り距離 (km)
                  </Label>
                  <Input aria-label="初乗り距離（km）"
                    type="number"
                    step="0.1"
                    min="0"
                    className="wm-num mt-1"
                    value={Number.isNaN(settings.baseKm) ? "" : settings.baseKm}
                    onChange={(e) => updateSetting("baseKm", e.target.value, Number.parseFloat)}
                  />
                </div>
                <div>
                  <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">初乗り料金</Label>
                  <Input aria-label="初乗り料金（円）"
                    type="number"
                    min="0"
                    className="wm-num mt-1"
                    value={Number.isNaN(settings.basePrice) ? "" : settings.basePrice}
                    onChange={(e) => updateSetting("basePrice", e.target.value, Number)}
                  />
                </div>
                <div>
                  <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">
                    加算単価 (/km)
                  </Label>
                  <Input aria-label="1kmあたりの料金（円）"
                    type="number"
                    min="0"
                    className="wm-num mt-1"
                    value={Number.isNaN(settings.perKmPrice) ? "" : settings.perKmPrice}
                    onChange={(e) => updateSetting("perKmPrice", e.target.value, Number)}
                  />
                  {!Number.isNaN(settings.perKmPrice) && settings.perKmPrice > 0 && (
                    <p className="mt-1 text-[10.5px] text-[var(--wm-ink-3)]">
                      ≒ 100円ごと <span className="wm-num font-semibold">{Math.round(100000 / settings.perKmPrice)}</span> m
                    </p>
                  )}
                </div>
                <div>
                  <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">迎車料金</Label>
                  <Input aria-label="迎車料金（円）"
                    type="number"
                    min="0"
                    className="wm-num mt-1"
                    value={Number.isNaN(settings.pickupFee) ? "" : settings.pickupFee}
                    onChange={(e) => updateSetting("pickupFee", e.target.value, Number)}
                  />
                </div>
              </div>

              <Collapsible open={showLongDistanceSettings} onOpenChange={setShowLongDistanceSettings}>
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="sm" className="w-full justify-between text-[13px]">
                    長距離割増設定
                    <ChevronDown className={`h-4 w-4 transition-transform ${showLongDistanceSettings ? "rotate-180" : ""}`} />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-2">
                  <div className="grid grid-cols-2 gap-3 rounded-[12px] bg-[var(--wm-surface)] p-3">
                    <div>
                      <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">
                        長距離閾値 (km)
                      </Label>
                      <Input aria-label="追加料金の開始距離（km）"
                        type="number"
                        step="0.1"
                        min="0"
                        className="wm-num mt-1 bg-card"
                        placeholder={vehicleType === "daiko" ? "10" : "未設定"}
                        value={Number.isNaN(settings.extraFromKm ?? Number.NaN) ? "" : settings.extraFromKm}
                        onChange={(e) => updateSetting("extraFromKm", e.target.value, Number.parseFloat)}
                      />
                    </div>
                    <div>
                      <Label className="text-[12px] font-semibold text-[var(--wm-ink-2)]">
                        追加単価 (/km)
                      </Label>
                      <Input aria-label="追加料金（円/km）"
                        type="number"
                        min="0"
                        className="wm-num mt-1 bg-card"
                        placeholder={vehicleType === "daiko" ? "100" : "未設定"}
                        value={Number.isNaN(settings.extraPerKm ?? Number.NaN) ? "" : settings.extraPerKm}
                        onChange={(e) => updateSetting("extraPerKm", e.target.value, Number)}
                      />
                      {settings.extraPerKm !== undefined && !Number.isNaN(settings.extraPerKm) && settings.extraPerKm > 0 && (
                        <p className="mt-1 text-[10.5px] text-[var(--wm-ink-3)]">
                          上乗せ単価のみで <span className="wm-num font-semibold">+{settings.extraPerKm}</span> 円/km
                        </p>
                      )}
                    </div>
                    <p className="col-span-2 text-[11px] text-[var(--wm-ink-3)]">
                      閾値を超えた距離分に追加単価が上乗せされます
                    </p>
                  </div>
                </CollapsibleContent>
              </Collapsible>
              {settingsInvalid && (
                <p className="text-[12px] text-destructive">
                  {(settings.baseKm === undefined || Number.isNaN(settings.baseKm) || settings.baseKm <= 0)
                    ? "初乗り距離は0より大きい値を入力してください。"
                    : hasLongDistance && settings.extraFromKm !== undefined && !Number.isNaN(settings.extraFromKm) && settings.extraFromKm < (settings.baseKm || 0)
                    ? "長距離閾値は初乗り距離以上に設定してください。"
                    : "0以上の値をすべて入力してください。"}
                </p>
              )}
            </div>
          )}

          {/* カスタム割増・割引 */}
          {requiresFareSettings && (
            <div className="wm-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="wm-h3 text-[14px] font-semibold">カスタム割増・割引</h3>
                <Button ref={addModifierButton} variant="ghost" size="sm" onClick={addModifier} className="h-8">
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  空欄で追加
                </Button>
              </div>

              {/* プリセットチップ */}
              <div>
                <Label className="text-[11px] font-semibold text-[var(--wm-ink-3)]">よく使うプリセット</Label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {MODIFIER_PRESETS.map((preset) => {
                    const sign = preset.amount >= 0 ? "+" : ""
                    const unit = preset.type === "percent" ? "%" : "円"
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => addModifierFromPreset(preset)}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--wm-line)] bg-card px-3 py-1.5 text-[11.5px] font-semibold text-[var(--wm-ink-2)] transition hover:border-[var(--wm-accent)]/40 hover:bg-[var(--wm-accent-soft)] hover:text-[var(--wm-accent-pressed)]"
                      >
                        <span>{preset.name}</span>
                        <span
                          className={`wm-num text-[10.5px] font-bold ${
                            preset.amount < 0 ? "text-blue-600" : "text-[var(--wm-accent-pressed)]"
                          }`}
                        >
                          {sign}
                          {preset.amount}
                          {unit}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* 一覧 */}
              {modifiers.length === 0 ? (
                <p className="text-center text-[12px] text-[var(--wm-ink-3)] py-2">
                  上のプリセットをタップ、または「空欄で追加」から
                </p>
              ) : (
                <>
                  <p className="text-[10.5px] text-[var(--wm-ink-3)]">
                    マイナス入力で割引、% は基本運賃 (距離料金 + 迎車料金) に適用
                  </p>
                  <div className="space-y-2">
                    {modifiers.map((mod, index) => {
                      const signed = signedAmountValue(mod)
                      const modifierLabel = `${index + 1}番目の調整${mod.name.trim() ? `「${mod.name.trim()}」` : ""}`
                      const isNegative = mod.direction === "subtract" && !Number.isNaN(mod.amount) && mod.amount > 0
                      return (
                        <div
                          key={mod.id}
                          className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[var(--wm-line)] bg-card p-2.5"
                        >
                          <Switch
                            checked={mod.enabled}
                            onCheckedChange={(checked) => updateModifier(mod.id, { enabled: checked })}
                            aria-label={`${modifierLabel}を適用`}
                          />
                          <Input aria-label={`${index + 1}番目の調整の名前`}
                            placeholder="名称"
                            className="h-9 flex-1 min-w-[120px] text-[13.5px]"
                            value={mod.name}
                            onChange={(e) => updateModifier(mod.id, { name: e.target.value })}
                          />
                          <Input aria-label={`${modifierLabel}の加算・割引額`}
                            type="number"
                            placeholder="±0"
                            className={`wm-num h-9 w-[90px] text-right text-[14px] font-semibold ${
                              isNegative ? "text-blue-600" : ""
                            }`}
                            value={signed}
                            onChange={(e) => setSignedAmount(mod.id, e.target.value)}
                          />
                          <Select
                            value={mod.type}
                            onValueChange={(v) => updateModifier(mod.id, { type: v as "fixed" | "percent" })}
                          >
                            <SelectTrigger aria-label={`${modifierLabel}の単位`} className="h-9 w-[64px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="fixed">円</SelectItem>
                              <SelectItem value="percent">%</SelectItem>
                            </SelectContent>
                          </Select>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 text-destructive hover:text-destructive"
                                aria-label={`${modifierLabel}を削除`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent onCloseAutoFocus={(event) => {
                              if (removedModifierId.current !== mod.id) return
                              event.preventDefault()
                              removedModifierId.current = null
                              addModifierButton.current?.focus()
                            }}>
                              <AlertDialogHeader>
                                <AlertDialogTitle>{modifierLabel}を削除しますか？</AlertDialogTitle>
                                <AlertDialogDescription>この調整を計算から外します。必要な場合は再度追加できます。</AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>キャンセル</AlertDialogCancel>
                                <AlertDialogAction onClick={() => removeModifier(mod.id)}>削除する</AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {!requiresFareSettings && (
            <div className="wm-card p-4 text-[12px] text-[var(--wm-ink-2)]">
              {mode === "total"
                ? "金額モードはメーター金額を直接入力するため、車種・料金設定・割増は使用されません。距離から運賃を推定したい場合は「距離」または「区間別」モードを選んでください。"
                : "区間別の「メーター金額から」は入力した総額をそのまま距離比で按分します。料金設定や割増を使って距離から計算したい場合は、上の小タブで「料金設定から」を選んでください。"}
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
