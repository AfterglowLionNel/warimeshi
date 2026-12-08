import { readJson } from "@/lib/security/read-json";
import { taxiCalculationSchema } from "@/lib/utils/taxi-calculation";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requestUserId } from "@/lib/auth/request-user";
import { requireSameOrigin } from "@/lib/security/origin-check";
import { getTaxiRecord, saveTaxiRecord } from "@/lib/services/taxi";

// 画面からの保存は、読み込んだときの最新の記録（baseRevision）を必ず添える。
const postSchema = taxiCalculationSchema.extend({
  tableId: z.string().uuid(),
  baseRevision: z.string().uuid().nullable(),
  vehicleType: z.enum(["taxi", "daiko"]),
});

export async function POST(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  const userId = await requestUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = postSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  return saveTaxiRecord(userId, parsed.data);
}

export async function GET(request: Request) {
  const userId = await requestUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tableId = new URL(request.url).searchParams.get("tableId");
  if (!tableId || !z.string().uuid().safeParse(tableId).success) {
    return NextResponse.json({ error: "tableId is required" }, { status: 400 });
  }
  return getTaxiRecord(userId, tableId);
}
