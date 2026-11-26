import { readJson } from "@/lib/security/read-json";
import { tableWrite } from "@/lib/db/table-write";
import { tableEvents } from "@/lib/events/table-events";
import { z } from "zod";
import { NextResponse } from "next/server";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { tables, payments, orders } from "@/lib/db/schema";
import { eq, and, isNull } from "drizzle-orm";
import { billingSettingsSchema, calculateBill } from "@/lib/utils/billing";
import { isUserTableMember } from "@/lib/auth/permissions";
import { generateInviteToken } from "@/lib/utils/invite-token";
import { requireSameOrigin } from "@/lib/security/origin-check";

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

  const parsed = z.object({ isLocked: z.boolean().optional(), autoLockAt: z.string().datetime({ offset: true }).nullable().optional(), regenerateInviteToken: z.boolean().optional(), billingSettings: billingSettingsSchema.optional(), expectedBillingVersion: z.number().int().min(0).optional() }).strict().refine(value => Object.keys(value).length > 0).safeParse(await readJson(request));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const body = parsed.data;

  return tableWrite(tableId, "table:updated", async (db) => {
    // Check ownership
    const [current] = await db.select().from(tables).where(eq(tables.id, tableId));
    const isOwner = current?.ownerUserId === userId;
    if (!isOwner) {
      return NextResponse.json({ error: "この操作を行う権限がありません" }, { status: 403 });
    }

    try {
      const updates: Record<string, unknown> = {};
      if (body.billingSettings) {
        if (body.expectedBillingVersion !== current.billingVersion) return NextResponse.json({ error: "税・お通しの設定が更新されています。最新の設定を確認してください。" }, { status: 409 });
        const [paid] = await db.select({ id: payments.id }).from(payments).where(and(eq(payments.tableId, tableId), eq(payments.isPaid, true))).limit(1);
        if (paid) return NextResponse.json({ error: "支払済みの記録があります。支払いを未払いに戻してから設定を変更してください。" }, { status: 409 });
        const active = await db.select({ total: orders.lineTotal }).from(orders).where(and(eq(orders.tableId, tableId), isNull(orders.deletedAt)));
        calculateBill(active.reduce((sum, row) => sum + row.total, 0), body.billingSettings);
        updates.billingSettings = body.billingSettings;
        updates.billingVersion = current.billingVersion + 1;
      }

      // Handle lock toggle
      if (typeof body.isLocked === "boolean") {
        updates.isLocked = body.isLocked;
        // If unlocking, also reset autoLockAt to 12 hours from now
        if (!body.isLocked) {
          updates.autoLockAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
        }
      }

      // Handle manual autoLockAt update
      if (body.autoLockAt !== undefined) {
        updates.autoLockAt = body.autoLockAt ? new Date(body.autoLockAt) : null;
      }

      // Handle invite token regeneration (invalidates old token)
      let newInviteToken: string | undefined;
      if (body.regenerateInviteToken === true) {
        newInviteToken = generateInviteToken();
        updates.inviteToken = newInviteToken;
        // Reset expiration to 7 days from now
        updates.inviteTokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      }

      updates.updatedAt = new Date();

      await db.update(tables).set(updates).where(eq(tables.id, tableId));

      // Fetch updated table to return
      const [updatedTable] = await db
        .select({
          id: tables.id,
          billingSettings: tables.billingSettings,
          billingVersion: tables.billingVersion,
          isLocked: tables.isLocked,
          autoLockAt: tables.autoLockAt,
          inviteToken: tables.inviteToken,
          inviteTokenExpiresAt: tables.inviteTokenExpiresAt,
        })
        .from(tables)
        .where(eq(tables.id, tableId))
        .limit(1);

      return NextResponse.json({
        success: true,
        billing_settings: updatedTable.billingSettings,
        billing_version: updatedTable.billingVersion,
        isLocked: updatedTable.isLocked,
        autoLockAt: updatedTable.autoLockAt?.toISOString() ?? null,
        inviteToken: newInviteToken ? updatedTable.inviteToken : undefined,
        inviteTokenExpiresAt: newInviteToken ? updatedTable.inviteTokenExpiresAt?.toISOString() : undefined,
      });
    } catch (error) {
      console.error("Table update error:", { type: error instanceof Error ? error.name : "UnknownError" });
      return NextResponse.json({ error: "Failed to update table" }, { status: 400 });
    }
  }, userId);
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

  try {
    const [table] = await db
      .select({
        id: tables.id,
        ownerUserId: tables.ownerUserId,
        billingSettings: tables.billingSettings,
        billingVersion: tables.billingVersion,
        name: tables.name,
        eventDate: tables.eventDate,
        inviteToken: tables.inviteToken,
        isArchived: tables.isArchived,
        archivedAt: tables.archivedAt,
        isLocked: tables.isLocked,
        autoLockAt: tables.autoLockAt,
        createdAt: tables.createdAt,
        updatedAt: tables.updatedAt,
      })
      .from(tables)
      .where(eq(tables.id, tableId))
      .limit(1);

    if (!table) {
      return NextResponse.json({ error: "Table not found" }, { status: 404 });
    }

    // invite_token はメンバー (またはオーナー) のみに返す。
    // 招待URLは「URL を持っている人は参加できる」設計だが、
    // tableId しか知らない第三者に渡すべき情報ではない。
    const isOwner = table.ownerUserId === userId;
    const isMember = isOwner ? true : await isUserTableMember(userId, tableId);

    if (!isMember || (table.isArchived && !isOwner)) return NextResponse.json({ error: "アクセス権限がありません" }, { status: 403 });

    return NextResponse.json({
      id: table.id,
      owner_user_id: table.ownerUserId,
      billing_settings: table.billingSettings,
      billing_version: table.billingVersion,
      name: table.name,
      event_date: table.eventDate.toISOString().split("T")[0],
      invite_token: isMember ? table.inviteToken : null,
      is_archived: table.isArchived,
      archived_at: table.archivedAt?.toISOString() ?? null,
      is_locked: table.isLocked,
      auto_lock_at: table.autoLockAt?.toISOString() ?? null,
      created_at: table.createdAt.toISOString(),
      updated_at: table.updatedAt.toISOString(),
    });
  } catch (error) {
    console.error("Table fetch error:", { type: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Failed to fetch table" }, { status: 400 });
  }
}
