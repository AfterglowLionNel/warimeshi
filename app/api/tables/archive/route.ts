import { readJson } from "@/lib/security/read-json";
import { tableEvents } from "@/lib/events/table-events";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { tables } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { requireSameOrigin } from "@/lib/security/origin-check";

const postSchema = z.object({
  tableId: z.string().uuid(),
  archive: z.boolean(),
});

const resolveUserId = requestUserId;

async function isTableOwner(userId: string, tableId: string): Promise<boolean> {
  const [table] = await db
    .select({ ownerUserId: tables.ownerUserId })
    .from(tables)
    .where(eq(tables.id, tableId))
    .limit(1);

  return table?.ownerUserId === userId;
}

export async function POST(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  const userId = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJson(request);
  const parsed = postSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const { tableId, archive } = parsed.data;

  // Check ownership
  const isOwner = await isTableOwner(userId, tableId);
  if (!isOwner) {
    return NextResponse.json({ error: "テーブルをアーカイブする権限がありません" }, { status: 403 });
  }

  try {
    const changed = await db
      .update(tables)
      .set({
        isArchived: archive,
        archivedAt: archive ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(and(eq(tables.id, tableId), eq(tables.ownerUserId, userId))).returning({ id: tables.id });
    if (!changed.length) return NextResponse.json({ error: "会計の状態が変更されました" }, { status: 409 });

    tableEvents.emitTableEvent(tableId, "member:left", {});
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Archive error:", { type: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Failed to update archive status" }, { status: 400 });
  }
}
