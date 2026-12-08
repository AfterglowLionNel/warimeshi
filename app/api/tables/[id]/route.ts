import { readJson } from "@/lib/security/read-json";
import { z } from "zod";
import { NextResponse } from "next/server";
import { requestUserId } from "@/lib/auth/request-user";
import { requireSameOrigin } from "@/lib/security/origin-check";
import { deleteTable, getTable, updateTable, updateTableSchema } from "@/lib/services/tables";

const resolveUserId = requestUserId;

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

  return deleteTable(userId, tableId);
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
