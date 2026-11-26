import { readJson } from "@/lib/security/read-json";
import { calculateTaxi, taxiCalculationSchema } from "@/lib/utils/taxi-calculation";
import { tableWrite } from "@/lib/db/table-write";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { tables, taxiRecords, tableMembers } from "@/lib/db/schema";
import { eq, desc, and } from "drizzle-orm";
import { isUserTableMember } from "@/lib/auth/permissions";
import { requireSameOrigin } from "@/lib/security/origin-check";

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

  const body = await readJson(request);
  const parsed = postSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const data = parsed.data;
  const result = calculateTaxi(data);
  if (!result) return NextResponse.json({ error: "金額・距離・人数・料金設定を確認してください" }, { status: 400 });

  return tableWrite(data.tableId, "payment:updated", async (db) => {
    // Check if user is member
    const [isMember] = await db.select({ id: tableMembers.id }).from(tableMembers).where(and(eq(tableMembers.tableId, data.tableId), eq(tableMembers.userId, userId))).limit(1);
    if (!isMember) {
      return NextResponse.json({ error: "このテーブルのメンバーではありません" }, { status: 403 });
    }

    const [table] = await db.select({ isArchived: tables.isArchived }).from(tables).where(eq(tables.id, data.tableId)).limit(1);
    if (table?.isArchived) return NextResponse.json({ error: "アーカイブ済みのテーブルは編集できません" }, { status: 403 });

    if (data.baseRevision !== undefined) {
      const [latest] = await db.select({ id: taxiRecords.id }).from(taxiRecords).where(eq(taxiRecords.tableId, data.tableId)).orderBy(desc(taxiRecords.createdAt)).limit(1);
      if ((latest?.id ?? null) !== data.baseRevision) return NextResponse.json({ error: "別の参加者が計算を更新しています。入力は保持しています。保存済みの内容を確認してから再試行してください。" }, { status: 409 });
    }
    try {
      const [inserted] = await db
        .insert(taxiRecords)
        .values({
          tableId: data.tableId,
          createdByUserId: userId,
          vehicleType: data.vehicleType,
          mode: data.mode,
          settings: data.settings,
          input: data.input,
          result,
        })
        .returning();

      return NextResponse.json({ success: true, data: inserted });
    } catch {
      console.error("Taxi record creation failed");
      return NextResponse.json({ error: "Failed to create taxi record" }, { status: 400 });
    }
  }, userId)

}

export async function GET(request: Request) {
  const userId = await requestUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const tableId = searchParams.get("tableId");

  if (!tableId || !z.string().uuid().safeParse(tableId).success) {
    return NextResponse.json({ error: "tableId is required" }, { status: 400 });
  }

  // Check if user is member
  const isMember = await isUserTableMember(userId, tableId);
  if (!isMember) {
    return NextResponse.json({ error: "このテーブルのメンバーではありません" }, { status: 403 });
  }

  const [table] = await db.select({ isArchived: tables.isArchived, ownerUserId: tables.ownerUserId }).from(tables).where(eq(tables.id, tableId)).limit(1);
  if (table?.isArchived && table.ownerUserId !== userId) return NextResponse.json({ error: "このテーブルはアーカイブされています" }, { status: 403 });

  try {
    const [data] = await db
      .select()
      .from(taxiRecords)
      .where(eq(taxiRecords.tableId, tableId))
      .orderBy(desc(taxiRecords.createdAt))
      .limit(1);

    return NextResponse.json({ data: data ?? null });
  } catch {
    console.error("Taxi records fetch failed");
    return NextResponse.json({ error: "Failed to fetch taxi records" }, { status: 400 });
  }
}
