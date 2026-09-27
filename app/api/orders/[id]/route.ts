import { z } from "zod";
import { tableWrite } from "@/lib/db/table-write";
import { NextResponse } from "next/server";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { orders, tables, tableMembers } from "@/lib/db/schema";
import { eq, and, isNull } from "drizzle-orm";

import { requireSameOrigin } from "@/lib/security/origin-check";
import { orderTotal } from "@/lib/utils/money";
import { calculateBill } from "@/lib/utils/billing";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const resolveUserId = requestUserId;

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

  const { id: orderId } = await params;
  const body = (await request.json().catch(() => null)) as unknown;
  const updates = isRecord(body) && isRecord(body.updates) ? body.updates : isRecord(body) ? body : {};

  if (!orderId || !z.string().uuid().safeParse(orderId).success) {
    return NextResponse.json({ error: "Invalid payload: order id is required" }, { status: 400 });
  }

  const [initial] = await db.select({ tableId: orders.tableId }).from(orders).where(eq(orders.id, orderId));
  if (!initial) return NextResponse.json({ error: "注文が見つかりません" }, { status: 404 });
  return tableWrite(initial.tableId, "order:updated", async (db) => {
    // Get the order
    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), isNull(orders.deletedAt)))
      .limit(1);

    if (!order) {
      return NextResponse.json({ error: "注文が見つかりませんでした" }, { status: 404 });
    }

    // Get table and check permissions
    const [[table], [member]] = await Promise.all([
      db
        .select({ id: tables.id, ownerUserId: tables.ownerUserId, isArchived: tables.isArchived })
        .from(tables)
        .where(eq(tables.id, order.tableId))
        .limit(1),
      db
        .select({ id: tableMembers.id, userId: tableMembers.userId })
        .from(tableMembers)
        .where(eq(tableMembers.id, order.memberId))
        .limit(1),
    ]);

    if (table?.isArchived) {
      return NextResponse.json({ error: "このテーブルはアーカイブされています" }, { status: 403 });
    }

    const isOwner = table?.ownerUserId === userId;
    const [activeMember] = await db.select({ id: tableMembers.id }).from(tableMembers).where(and(eq(tableMembers.tableId, order.tableId), eq(tableMembers.userId, userId))).limit(1);
    if (!isOwner && !activeMember) return NextResponse.json({ error: "この会計の参加者ではありません" }, { status: 403 });
    const isCreator = order.createdByUserId === userId;
    const isOrderMember = member?.userId === userId;

    if (!isOwner && !isCreator && !isOrderMember) {
      return NextResponse.json({ error: "注文を編集する権限がありません" }, { status: 403 });
    }

    const unitPrice = updates.unit_price !== undefined ? updates.unit_price : order.unitPrice;
    const quantity = updates.quantity !== undefined ? updates.quantity : order.quantity;
    let itemName = order.itemName ?? null;

    if (updates.item_name !== undefined) {
      if (updates.item_name !== null && typeof updates.item_name !== "string") {
        return NextResponse.json({ error: "item_name が不正です" }, { status: 400 });
      }
      itemName = typeof updates.item_name === "string" ? updates.item_name.trim() : null;
      if (itemName && itemName.length > 200) {
        return NextResponse.json({ error: "品名は200文字以内で入力してください" }, { status: 400 });
      }
    }

    if (typeof unitPrice !== "number" || !Number.isInteger(unitPrice) || unitPrice < 0 || unitPrice > 10_000_000) {
      return NextResponse.json({ error: "金額が不正です" }, { status: 400 });
    }

    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 10_000) {
      return NextResponse.json({ error: "数量が不正です" }, { status: 400 });
    }

    let lineTotal: number;
    try { lineTotal = orderTotal(unitPrice, quantity); }
    catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "金額が不正です" }, { status: 400 });
    }

    // member_id を変更する場合、新しい member が同じ table に所属していることを確認。
    // 検証なしだと他人の注文を別メンバー (別テーブルすら) に付け替えて精算を歪められる。
    let nextMemberId = order.memberId;
    if (updates.member_id !== undefined && updates.member_id !== order.memberId) {
      const requestedMemberId = updates.member_id;
      if (typeof requestedMemberId !== "string" || !z.string().uuid().safeParse(requestedMemberId).success) {
        return NextResponse.json({ error: "member_id が不正です" }, { status: 400 });
      }
      const [targetMember] = await db
        .select({ id: tableMembers.id })
        .from(tableMembers)
        .where(and(eq(tableMembers.id, requestedMemberId), eq(tableMembers.tableId, order.tableId)))
        .limit(1);
      if (!targetMember) {
        return NextResponse.json(
          { error: "指定されたメンバーはこのテーブルに存在しません" },
          { status: 400 },
        );
      }
      nextMemberId = requestedMemberId;
    }

    try {
      const [billingTable] = await db.select({ billing: tables.billingSettings }).from(tables).where(eq(tables.id, order.tableId));
      const active = await db.select({ id: orders.id, total: orders.lineTotal }).from(orders).where(and(eq(orders.tableId, order.tableId), isNull(orders.deletedAt)));
      calculateBill(active.reduce((sum, row) => sum + (row.id === orderId ? lineTotal : row.total), 0), billingTable?.billing);
      await db
        .update(orders)
        .set({
          memberId: nextMemberId,
          itemName,
          unitPrice,
          quantity,
          lineTotal,
          sourceUnitPrice: order.sharedGroupId ? null : unitPrice,
          sourceQuantity: order.sharedGroupId ? null : quantity,
          updatedAt: new Date(),
        })
        .where(and(eq(orders.id, orderId), isNull(orders.deletedAt)));


      return NextResponse.json({ success: true });
    } catch (error) {
      console.error("Order update error:", { type: error instanceof Error ? error.name : "UnknownError" });
      return NextResponse.json({ error: "Failed to update order" }, { status: 400 });
    }
  })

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

  const { id: orderId } = await params;
  if (!orderId || !z.string().uuid().safeParse(orderId).success) {
    return NextResponse.json({ error: "Order id is required" }, { status: 400 });
  }

  const [initial] = await db.select({ tableId: orders.tableId }).from(orders).where(eq(orders.id, orderId));
  if (!initial) return NextResponse.json({ error: "注文が見つかりません" }, { status: 404 });
  return tableWrite(initial.tableId, "order:deleted", async (db) => {
    // Get the order to check permissions
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);

    if (!order) {
      return NextResponse.json({ error: "注文が見つかりませんでした" }, { status: 404 });
    }

    // Get table ownership
    const [table] = await db
      .select({ ownerUserId: tables.ownerUserId, isArchived: tables.isArchived })
      .from(tables)
      .where(eq(tables.id, order.tableId))
      .limit(1);

    if (table?.isArchived) {
      return NextResponse.json({ error: "アーカイブ済みのテーブルは編集できません" }, { status: 403 });
    }
    const isOwner = table?.ownerUserId === userId;
    const [activeMember] = await db.select({ id: tableMembers.id }).from(tableMembers).where(and(eq(tableMembers.tableId, order.tableId), eq(tableMembers.userId, userId))).limit(1);
    if (!isOwner && !activeMember) return NextResponse.json({ error: "この会計の参加者ではありません" }, { status: 403 });
    const isCreator = order.createdByUserId === userId;

    const [member] = await db
      .select({ userId: tableMembers.userId })
      .from(tableMembers)
      .where(eq(tableMembers.id, order.memberId))
      .limit(1);

    const isOrderMember = member?.userId === userId;

    if (!isOwner && !isCreator && !isOrderMember) {
      return NextResponse.json({ error: "注文を削除する権限がありません" }, { status: 403 });
    }

    try {
      await db
        .update(orders)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(orders.id, orderId));


      return NextResponse.json({ success: true });
    } catch (error) {
      console.error("Order deletion error:", { type: error instanceof Error ? error.name : "UnknownError" });
      return NextResponse.json({ error: "Failed to delete order" }, { status: 400 });
    }
  })

}
