import { readJson } from "@/lib/security/read-json";
import { tableEvents } from "@/lib/events/table-events";
import { z } from "zod";
import { NextResponse } from "next/server";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { tables } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { requireSameOrigin } from "@/lib/security/origin-check";
import { getTable, updateTable, updateTableSchema } from "@/lib/services/tables";

const resolveUserId = requestUserId;

async function isTableOwner(userId: string, tableId: string): Promise<boolean> {
  const [table] = await db
    .select({ ownerUserId: tables.ownerUserId })
    .from(tables)
    .where(eq(tables.id, tableId))
    .limit(1);

  return table?.ownerUserId === userId;
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  const userId = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: tableId } = await params;
  if (!z.string().uuid().safeParse(tableId).success) {
    return NextResponse.json({ error: "Table id is required" }, { status: 400 });
  }

  // Check ownership
  const isOwner = await isTableOwner(userId, tableId);
  if (!isOwner) {
    return NextResponse.json({ error: "テーブルを削除する権限がありません" }, { status: 403 });
  }

  try {
    const deleted = await db.delete(tables).where(and(eq(tables.id, tableId), eq(tables.ownerUserId, userId))).returning({ id: tables.id });
    if (!deleted.length) return NextResponse.json({ error: "会計の状態が変更されました" }, { status: 409 });
    tableEvents.emitTableEvent(tableId, "member:left", {});
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Table deletion error:", { type: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Failed to delete table" }, { status: 400 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  const userId = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: tableId } = await params;
  if (!tableId || !z.string().uuid().safeParse(tableId).success) {
    return NextResponse.json({ error: "Table id is required" }, { status: 400 });
  }

  const parsed = updateTableSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  return updateTable(userId, tableId, parsed.data);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: tableId } = await params;
  if (!z.string().uuid().safeParse(tableId).success) {
    return NextResponse.json({ error: "Table id is required" }, { status: 400 });
  }

  return getTable(userId, tableId);
}
