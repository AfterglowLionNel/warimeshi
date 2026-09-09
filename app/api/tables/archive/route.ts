import { NextResponse } from "next/server";
import { z } from "zod";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { tables } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { tableEvents } from "@/lib/events/table-events";
import { requireSameOrigin } from "@/lib/security/origin-check";

const postSchema = z.object({
  tableId: z.string().uuid(),
  archive: z.boolean(),
});

const resolveUserId = requestUserId;


export async function POST(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  const userId = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = postSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const { tableId, archive } = parsed.data;

  try {
    const response = await db.transaction(async tx => {
      const [table] = await tx.select().from(tables).where(eq(tables.id, tableId)).for("update");
      if (!table || table.ownerUserId !== userId) return NextResponse.json({ error: "会計をアーカイブする権限がありません" }, { status: 403 });
      await tx.update(tables).set({ isArchived: archive, archivedAt: archive ? table.archivedAt || new Date() : null, updatedAt: new Date() }).where(eq(tables.id, tableId));
      return NextResponse.json({ success: true });
    });
    if (response.ok) tableEvents.emitTableEvent(tableId, "table:updated", {});
    return response;
  } catch (error) {
    console.error("Archive error:", { type: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Failed to update archive status" }, { status: 400 });
  }
}
