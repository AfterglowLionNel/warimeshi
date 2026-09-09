import { tableWrite } from "@/lib/db/table-write";
import { NextResponse } from "next/server";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { users, tables, orders, orderRequests, tableMembers } from "@/lib/db/schema";
import { eq, and, isNull, desc, inArray } from "drizzle-orm";

import { requireSameOrigin } from "@/lib/security/origin-check";
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { createHash, randomUUID } from "crypto";
import { z } from "zod";
import { MAX_ORDER_TOTAL, orderTotal, allocateYen } from "@/lib/utils/money";

// 入力検証: ad-hoc な Number(...) を避け、数値範囲・文字列長を Zod で固める。
const orderInsertSchema = z
  .object({
    table_id: z.string().uuid(),
    member_id: z.string().uuid(),
    member_ids: z.array(z.string().uuid()).max(100).optional(),
    item_name: z.string().trim().max(200).nullable().optional().transform((v) => v ?? null),
    unit_price: z.number().int("単価は整数円で入力してください").min(0).max(10_000_000),
    quantity: z.number().int().min(1).max(10_000),
    line_total: z.number().int().min(0).max(MAX_ORDER_TOTAL).optional(),
    shared_group_id: z.string().uuid().optional(),
    is_shared: z.boolean().optional(),
  })
  .strict()
  .superRefine((order, ctx) => {
    if (order.unit_price * order.quantity > MAX_ORDER_TOTAL) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["quantity"], message: "1品の合計は100,000,000円以下にしてください" });
    }
    if (order.member_ids && new Set(order.member_ids).size !== order.member_ids.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["member_ids"], message: "共有する参加者が重複しています" });
    }
  });

const ordersBodySchema = z.object({
  requestId: z.string().uuid("画面を再読み込みしてから注文を追加してください"),
  orders: z.array(orderInsertSchema).min(1).max(50),
}).strict();

type OrderInsertPayload = z.infer<typeof orderInsertSchema>;

async function resolveUserId(request: Request): Promise<{ userId: string | null; isGuest: boolean }> {
  const userId = await requestUserId(request);
  const [user] = userId ? await db.select({ isGuest: users.isGuestUser }).from(users).where(eq(users.id, userId)) : [];
  return { userId, isGuest: !!user?.isGuest };
}

async function isUserTableMemberDirect(userId: string, tableId: string, queryDb: Pick<typeof db, "select"> = db): Promise<boolean> {
  const [member] = await queryDb
    .select({ id: tableMembers.id })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
    .limit(1);
  return !!member;
}

export async function POST(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  // 注文作成は IP あたり 1 分 60 回まで
  const limit = await rateLimit(clientKey(request, "order-create"), { windowSec: 60, max: 60 });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "操作が早すぎます。少し待ってからお試しください。" },
      { status: 429, headers: rateLimitHeaders(limit) },
    );
  }

  const { userId } = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = ordersBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "リクエストの内容が不正です", details: parsed.error.issues.map((i) => i.message) },
      { status: 400 },
    );
  }
  const ordersList: OrderInsertPayload[] = parsed.data.orders;
  const requestId = parsed.data.requestId;
  const payloadHash = createHash("sha256").update(JSON.stringify(ordersList)).digest("hex");

  const tableId = ordersList[0]?.table_id;
  if (!tableId || ordersList.some((o) => o.table_id !== tableId)) {
    return NextResponse.json({ error: "Invalid table id" }, { status: 400 });
  }

  return tableWrite(tableId, "order:created", async (db) => {
    // Check table access
    const [table] = await db
      .select({ id: tables.id, ownerUserId: tables.ownerUserId, isArchived: tables.isArchived })
      .from(tables)
      .where(eq(tables.id, tableId))
      .limit(1);

    if (table?.isArchived) {
      return NextResponse.json({ error: "This table is archived" }, { status: 403 });
    }

    // Check if user is member
    const isMember = await isUserTableMemberDirect(userId, tableId, db);
    if (!isMember) {
      return NextResponse.json({ error: "このテーブルのメンバーではありません" }, { status: 403 });
    }

    const [previous] = await db.select().from(orderRequests).where(and(eq(orderRequests.tableId, tableId), eq(orderRequests.requestId, requestId)));
    if (previous) {
      if (previous.createdByUserId !== userId || previous.payloadHash !== payloadHash) {
        return NextResponse.json({ error: "同じ送信の内容が変更されています。一覧を確認してから新しい注文として追加してください。" }, { status: 409 });
      }
      const saved = await db.select().from(orders).where(and(eq(orders.tableId, tableId), inArray(orders.id, previous.orderIds), isNull(orders.deletedAt)));
      if (saved.length !== previous.orderIds.length) {
        return NextResponse.json({ error: "この注文は送信後に削除されています。一覧を確認してください。再送による追加は行っていません。" }, { status: 409 });
      }
      return NextResponse.json({ success: true, replayed: true, data: saved });
    }

    // 全ての member_id / member_ids が同じテーブルに属していることを保証する。
    // これがないと、自分のメンバーで注文しているふりをして、他テーブルのメンバーに送金が回る。
    const referencedMemberIds = Array.from(
      new Set(
        ordersList.flatMap((o) => [o.member_id, ...(o.member_ids ?? [])]).filter(Boolean),
      ),
    );
    if (referencedMemberIds.length > 0) {
      const membersInTable = await db
        .select({ id: tableMembers.id })
        .from(tableMembers)
        .where(and(eq(tableMembers.tableId, tableId), inArray(tableMembers.id, referencedMemberIds)));
      if (membersInTable.length !== referencedMemberIds.length) {
        return NextResponse.json(
          { error: "指定されたメンバーの一部はこのテーブルに存在しません" },
          { status: 400 },
        );
      }
    }

    try {
      // Expand orders with member_ids into individual orders with shared_group_id
      const expandedOrders: (OrderInsertPayload & { line_total: number })[] = [];
      for (const input of ordersList) {
        const order = { ...input, line_total: orderTotal(input.unit_price, input.quantity) };
        if (order.member_ids && order.member_ids.length > 1) {
          const groupId = randomUUID();
          const perPerson = Math.floor(order.line_total / order.member_ids.length);
          const remainder = order.line_total - perPerson * order.member_ids.length;
          for (let i = 0; i < order.member_ids.length; i++) {
            expandedOrders.push({
              ...order,
              member_id: order.member_ids[i],
              line_total: perPerson + (i < remainder ? 1 : 0),
              unit_price: perPerson + (i < remainder ? 1 : 0),
              quantity: 1,
              shared_group_id: groupId,
            });
          }
        } else {
          expandedOrders.push({ ...order, shared_group_id: undefined, is_shared: false });
        }
      }

      const ordersToInsert = expandedOrders.map((order) => ({
        tableId: order.table_id,
        memberId: order.member_id,
        itemName: order.item_name,
        unitPrice: order.unit_price,
        quantity: order.quantity,
        lineTotal: order.line_total,
        isShared: !!order.shared_group_id,
        sharedGroupId: order.shared_group_id ?? null,
        createdByUserId: userId,
      }));

      const insertedOrders = await db.insert(orders).values(ordersToInsert).returning();
      await db.insert(orderRequests).values({ tableId, requestId, createdByUserId: userId, payloadHash, orderIds: insertedOrders.map(order => order.id) });
      return NextResponse.json({ success: true, data: insertedOrders });
    } catch (error) {
      console.error("Order creation error:", { type: error instanceof Error ? error.name : "UnknownError" });
      return NextResponse.json({ error: "Failed to create orders" }, { status: 400 });
    }
  })

}

// A shared dish is one edit. Authorize and validate the whole group before writing any row.
export async function PATCH(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;
  const userId = await requestUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = z.object({
    tableId: z.string().uuid(), sharedGroupId: z.string().uuid(),
    expected: z.array(z.object({ id: z.string().uuid(), updatedAt: z.string().datetime({ offset: true }) })).min(1).max(100),
    itemName: z.string().trim().max(200), totalAmount: z.number().int().min(0).max(MAX_ORDER_TOTAL),
  }).strict().safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "品名・金額・共有する注文を確認してください" }, { status: 400 });
  const data = parsed.data;
  return tableWrite(data.tableId, "order:updated", async tx => {
    const [table] = await tx.select({ ownerId: tables.ownerUserId }).from(tables).where(eq(tables.id, data.tableId));
    const [member] = await tx.select({ id: tableMembers.id }).from(tableMembers).where(and(eq(tableMembers.tableId, data.tableId), eq(tableMembers.userId, userId)));
    if (!member) return NextResponse.json({ error: "この会計の参加者ではありません" }, { status: 403 });
    const group = await tx.select().from(orders).where(and(eq(orders.tableId, data.tableId), eq(orders.sharedGroupId, data.sharedGroupId), isNull(orders.deletedAt))).orderBy(orders.id);
    if (!group.length) return NextResponse.json({ error: "共有注文が見つかりません" }, { status: 404 });
    if (group.some(order => table.ownerId !== userId && order.createdByUserId !== userId && order.memberId !== member.id)) {
      return NextResponse.json({ error: "共有注文全体を編集する権限がありません" }, { status: 403 });
    }
    if (data.expected.length !== group.length || new Set(data.expected.map(o => o.id)).size !== group.length || group.some(order => {
      const expected = data.expected.find(o => o.id === order.id);
      return !expected || new Date(expected.updatedAt).getTime() !== order.updatedAt.getTime();
    })) return NextResponse.json({ error: "注文が更新されています。一覧を最新にして、共有注文全体を選び直してください。入力は保持しています。" }, { status: 409 });
    const amounts = allocateYen(data.totalAmount, group.map(() => 1));
    const updated = [];
    for (let i = 0; i < group.length; i++) {
      const [row] = await tx.update(orders).set({ itemName: data.itemName || null, unitPrice: amounts[i], quantity: 1, lineTotal: amounts[i], updatedAt: new Date() }).where(eq(orders.id, group[i].id)).returning();
      updated.push(row);
    }
    return NextResponse.json({ success: true, data: updated });
  });
}

export async function GET(request: Request) {
  const { userId } = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const tableId = searchParams.get("tableId");

  if (!tableId || !z.string().uuid().safeParse(tableId).success) {
    return NextResponse.json({ error: "tableId is required" }, { status: 400 });
  }

  // Check table access
  const [table] = await db
    .select({ id: tables.id, ownerUserId: tables.ownerUserId, isArchived: tables.isArchived })
    .from(tables)
    .where(eq(tables.id, tableId))
    .limit(1);

  if (table?.isArchived && table.ownerUserId !== userId) {
    return NextResponse.json({ error: "This table is archived" }, { status: 403 });
  }

  // Check membership
  const isMember = await isUserTableMemberDirect(userId, tableId);
  const isOwner = table?.ownerUserId === userId;

  if (!isMember && !isOwner) {
    return NextResponse.json({ error: "アクセス権限がありません" }, { status: 403 });
  }

  try {
    const ordersData = await db
      .select({
        id: orders.id,
        tableId: orders.tableId,
        memberId: orders.memberId,
        createdByUserId: orders.createdByUserId,
        itemName: orders.itemName,
        unitPrice: orders.unitPrice,
        quantity: orders.quantity,
        lineTotal: orders.lineTotal,
        isShared: orders.isShared,
        sharedGroupId: orders.sharedGroupId,
        deletedAt: orders.deletedAt,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
        member: {
          id: tableMembers.id,
          tableId: tableMembers.tableId,
          userId: tableMembers.userId,
          displayName: tableMembers.displayName,
          isMaster: tableMembers.isMaster,
          isGuest: tableMembers.isGuest,
          joinedAt: tableMembers.joinedAt,
        },
      })
      .from(orders)
      .leftJoin(tableMembers, eq(orders.memberId, tableMembers.id))
      .where(and(eq(orders.tableId, tableId), isNull(orders.deletedAt)))
      .orderBy(desc(orders.createdAt));

    return NextResponse.json({ data: ordersData });
  } catch (error) {
    console.error("Orders fetch error:", { type: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 400 });
  }
}
