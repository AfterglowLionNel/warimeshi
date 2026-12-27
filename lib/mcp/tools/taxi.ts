import { z } from "zod"
import { calculateTaxi, type TaxiResult } from "@/lib/utils/taxi-calculation"
import { getTaxiRecord, saveTaxiRecord, taxiSaveSchema } from "@/lib/services/taxi"
import {
  fail,
  ok,
  read,
  READ_ONLY,
  serviceFail,
  type ToolContext,
  type ToolResult,
} from "./context"
import { uuid } from "./inputs"

// タクシーの割り勘の計算と保存。

const taxiInput = z.object({
  mode: z.enum(["total", "dropoff"]),
  totalFare: z.number().int().min(1).max(100_000_000).optional().describe("mode=total"),
  personCount: z.number().int().min(1).max(30).optional().describe("mode=total"),
  meterFare: z
    .number()
    .int()
    .min(1)
    .max(100_000_000)
    .optional()
    .describe("mode=dropoff: final meter fare"),
  equalSurcharge: z
    .number()
    .int()
    .min(0)
    .max(100_000_000)
    .optional()
    .describe("mode=dropoff: tolls or pickup fee shared equally"),
  stops: z
    .array(
      z.object({
        name: z.string().trim().max(50).optional(),
        distanceKm: z
          .number()
          .min(0.01)
          .max(10000)
          .optional()
          .describe("km from the previous stop (from the pickup point for the first stop)"),
        distanceFromStartKm: z
          .number()
          .min(0.01)
          .max(10000)
          .optional()
          .describe("km from the pickup point; must increase from stop to stop"),
        dropCount: z.number().int().min(1).max(99),
      }),
    )
    .min(1)
    .max(30)
    .optional(),
})

const TAXI_SETTINGS = { baseKm: 1.096, basePrice: 500, perKmPrice: 392, pickupFee: 0 }

const TAXI_DESCRIPTION = [
  "mode=total splits one meter fare evenly.",
  "mode=dropoff splits when people get off at different stops: give the final meter fare and the stops in the order the taxi reaches them, with how many people get off at each.",
  "For each stop give exactly one distance: distanceKm = km from the PREVIOUS stop (from the pickup point for the first stop), or distanceFromStartKm = km from the pickup point. Do not mix them up: people getting off at the 3 km and 7 km points are distanceKm 3 and 4, or distanceFromStartKm 3 and 7.",
  "Split each leg among the riders still in the car. Share any equalSurcharge among all passengers.",
  "The result lists each stop with distanceFromStartKm; show it to the user so a wrong distance is noticed.",
].join(" ")

// AI から受け取った入力を、サイトと同じ計算の形にする。
function taxiCalculation(args: z.infer<typeof taxiInput>):
  | {
      calc: {
        mode: "total" | "segments"
        settings: typeof TAXI_SETTINGS
        input: Record<string, unknown>
      }
    }
  | { error: ToolResult } {
  if (args.mode === "total")
    return {
      calc: {
        mode: "total",
        settings: TAXI_SETTINGS,
        input: {
          totalAmount: String(args.totalFare ?? ""),
          totalPersonCount: args.personCount ?? 2,
        },
      },
    }
  // 区間の距離にそろえる。出発地からの距離で渡された降車地は、前の降車地との差にする。
  const legs: number[] = []
  let fromStart = 0
  for (const stop of args.stops ?? []) {
    if ((stop.distanceKm === undefined) === (stop.distanceFromStartKm === undefined)) {
      return {
        error: fail(
          "降車地ごとに、前の降車地からの距離（distanceKm）か出発地からの距離（distanceFromStartKm）のどちらか一方を指定してください。",
          "invalid",
        ),
      }
    }
    const leg = stop.distanceKm ?? Math.round((stop.distanceFromStartKm! - fromStart) * 1000) / 1000
    if (!(leg > 0))
      return {
        error: fail("出発地からの距離は、降りる順に大きくなるように指定してください。", "invalid"),
      }
    legs.push(leg)
    fromStart = Math.round((fromStart + leg) * 1000) / 1000
  }
  return {
    calc: {
      mode: "segments",
      settings: TAXI_SETTINGS,
      input: {
        segmentInputMode: "fare",
        segmentMeterFare: String(args.meterFare ?? ""),
        segmentEqualSurcharge: args.equalSurcharge ? String(args.equalSurcharge) : "",
        splitMethod: "segment",
        segments: (args.stops ?? []).map((s, i) => ({
          id: `s${i + 1}`,
          name: s.name ?? `${i + 1}か所目`,
          distanceKm: legs[i],
          dropCount: s.dropCount,
        })),
      },
    },
  }
}

const TAXI_INVALID = {
  total: "入力を確認してください。メーターの金額と人数（1人以上）を指定します。",
  dropoff:
    "入力を確認してください。メーターの金額、降車地ごとの距離（0より大きい値）と降りる人数（1人以上）を指定します。",
}

// 降車地ごとの金額を、読みやすい形にして返す。
function taxiView(result: TaxiResult): Record<string, unknown> {
  if (result.mode !== "segments") return { result }
  const stops = result.segments.map((seg, i) => ({
    name: seg.name,
    distanceFromPreviousKm: seg.distanceKm,
    distanceFromStartKm: Math.round(seg.distanceFromStart * 1000) / 1000,
    dropCount: seg.dropCount,
    amountPerPerson: result.passengers[i].amount,
    peoplePayingOneYenMore: result.passengers[i].extraYenCount,
    subtotal: result.passengers[i].totalAmount,
  }))
  return {
    splitMethod: result.splitMethod,
    totalFare: result.totalFare,
    equalSurcharge: result.equalSurcharge,
    totalDistanceKm: result.totalDistance,
    stops,
    result,
  }
}

export function registerCalculateTaxi({ server, run }: ToolContext) {
  server.registerTool(
    "calculate_taxi",
    {
      title: "タクシー割り勘の計算",
      description:
        "Split a taxi fare. " +
        TAXI_DESCRIPTION +
        " To keep the result in a bill, use save_taxi_split.",
      inputSchema: taxiInput,
      annotations: { ...READ_ONLY, title: "タクシー割り勘の計算" },
    },
    async args =>
      run("calculate_taxi", null, async () => {
        const built = taxiCalculation(args)
        if ("error" in built) return built.error
        const result = calculateTaxi(built.calc)
        if (!result || (args.mode === "dropoff" && result.mode !== "segments"))
          return fail(TAXI_INVALID[args.mode], "invalid")
        return ok(taxiView(result))
      }),
  )
}

export function registerGetTaxiSplit({ server, actor, run }: ToolContext) {
  server.registerTool(
    "get_taxi_split",
    {
      title: "保存したタクシー割り勘",
      description:
        "Get the taxi split saved in a bill (the latest one), with each stop's amount per person. saved=false when nothing has been saved yet.",
      inputSchema: z.object({ billId: uuid }),
      annotations: { ...READ_ONLY, title: "保存したタクシー割り勘" },
    },
    async ({ billId }) =>
      run("get_taxi_split", billId, async () => {
        const r = await read(await getTaxiRecord(actor.userId, billId))
        if (!r.ok) return serviceFail(r)
        const record = r.data.data as {
          vehicleType: string
          createdAt: string
          result: TaxiResult | null
        } | null
        if (!record?.result)
          return ok(
            { billId, saved: false },
            "この会計には、保存したタクシーの割り勘がありません。",
          )
        return ok({
          billId,
          saved: true,
          vehicleType: record.vehicleType,
          savedAt: record.createdAt,
          ...taxiView(record.result),
        })
      }),
  )
}

export function registerSaveTaxiSplit({ server, actor, run }: ToolContext) {
  server.registerTool(
    "save_taxi_split",
    {
      title: "タクシー割り勘を会計に保存",
      description:
        "Calculate a taxi split exactly like calculate_taxi and save it to a bill, so the members can see it later (get_taxi_split, or the taxi page of the app). Show the calculate_taxi result to the user first and save only after they agree. Each save adds a new record and the latest one is shown. " +
        TAXI_DESCRIPTION,
      inputSchema: taxiInput.extend({
        billId: uuid,
        vehicleType: z
          .enum(["taxi", "daiko"])
          .default("taxi")
          .describe("taxi, or daiko = 運転代行"),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
        title: "タクシー割り勘を会計に保存",
      },
    },
    async ({ billId, vehicleType, ...args }) =>
      run("save_taxi_split", billId, async () => {
        const built = taxiCalculation(args)
        if ("error" in built) return built.error
        const parsed = taxiSaveSchema.safeParse({ tableId: billId, vehicleType, ...built.calc })
        if (!parsed.success) return fail(TAXI_INVALID[args.mode], "invalid")
        const r = await read(await saveTaxiRecord(actor.userId, parsed.data))
        if (!r.ok)
          return r.status === 400 ? fail(TAXI_INVALID[args.mode], "invalid") : serviceFail(r)
        const saved = r.data.data as { id: string; createdAt: string; result: TaxiResult }
        return ok(
          {
            billId,
            saved: true,
            vehicleType,
            savedAt: saved.createdAt,
            ...taxiView(saved.result),
          },
          "タクシーの割り勘を会計に保存しました。",
        )
      }),
  )
}
