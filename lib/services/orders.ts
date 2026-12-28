import "server-only"
import { NextResponse } from "next/server"
import { createHash, randomUUID } from "crypto"
import { z } from "zod"
import { eq, and, or, ne, isNull, isNotNull, desc, inArray } from "drizzle-orm"
import { db } from "@/lib/db"
import { tables, orders, orderRequests, tableMembers, menuItems } from "@/lib/db/schema"
import { tableWrite } from "@/lib/db/table-write"
import { MAX_ORDER_TOTAL, orderTotal, allocateYen } from "@/lib/utils/money"
import { participantCount } from "./bill-inputs"
import { calculateBill } from "@/lib/utils/billing"
import { sharedOrderSource } from "@/lib/utils/shared-order"

// Web の注文 API と MCP の注文ツールが同じ検証・冪等・保存を使うための処理。
// 権限: 会計の参加者なら、だれの名義の注文でも追加・変更・削除できる。
// 精算の確定と会計の設定は幹事だけ（lib/services/settlement.ts、lib/services/tables.ts）。

// 入力検証: ad-hoc な Number(...) を避け、数値範囲・文字列長を Zod で固める。
export const orderInsertSchema = z
  .object({
    table_id: z.string().uuid(),
    member_id: z.string().uuid(),
    member_ids: z.array(z.string().uuid()).max(100).optional(),
    item_name: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .optional()
      .transform(v => v ?? null),
    unit_price: z.number().int("単価は整数で入力してください").min(0).max(10_000_000),
    quantity: z.number().int().min(1).max(10_000),
    line_total: z.number().int().min(0).max(MAX_ORDER_TOTAL).optional(),
    shared_group_id: z.string().uuid().optional(),
    is_shared: z.boolean().optional(),
    menu_item_id: z.string().uuid().optional(),
    menu_version: z.number().int().min(1).optional(),
    billing_version: z.number().int().min(0).optional(),
  })
  .strict()
  .superRefine((order, ctx) => {
    if (order.unit_price * order.quantity > MAX_ORDER_TOTAL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quantity"],
        message: "1品の合計は100,000,000円以下にしてください",
      })
    }
    if (order.member_ids && new Set(order.member_ids).size !== order.member_ids.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["member_ids"],
        message: "シェアする人が重複しています",
      })
    }
  })

export const ordersBodySchema = z
  .object({
    requestId: z.string().uuid("画面を再読み込みしてから注文を追加してください"),
    orders: z.array(orderInsertSchema).min(1).max(50),
  })
  .strict()

export type OrderInsertPayload = z.infer<typeof orderInsertSchema>
export type OrdersBody = z.infer<typeof ordersBodySchema>

async function isUserTableMemberDirect(
  userId: string,
  tableId: string,
  queryDb: Pick<typeof db, "select"> = db,
): Promise<boolean> {
  const [member] = await queryDb
    .select({ id: tableMembers.id })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
    .limit(1)
  return !!member
}

export type CreateOrdersOptions = {
  // MCP の確認コード用。プレビュー時の税設定の版と一致するときだけ保存する。
  expectedBillingVersion?: number
}

export async function createOrders(
  userId: string,
  body: OrdersBody,
  options: CreateOrdersOptions = {},
) {
  const ordersList: OrderInsertPayload[] = body.orders
  const requestId = body.requestId
  const payloadHash = createHash("sha256").update(JSON.stringify(ordersList)).digest("hex")

  const tableId = ordersList[0]?.table_id
  if (!tableId || ordersList.some(o => o.table_id !== tableId)) {
    return NextResponse.json(
      { error: "違うテーブルの注文は、まとめて追加できません" },
      { status: 400 },
    )
  }

  return tableWrite(
    tableId,
    "order:created",
    async db => {
      // Check table access
      const [table] = await db
        .select({
          id: tables.id,
          ownerUserId: tables.ownerUserId,
          isArchived: tables.isArchived,
          billingSettings: tables.billingSettings,
          billingVersion: tables.billingVersion,
        })
        .from(tables)
        .where(eq(tables.id, tableId))
        .limit(1)

      if (table?.isArchived) {
        return NextResponse.json(
          { error: "アーカイブ済みのテーブルは編集できません" },
          { status: 403 },
        )
      }

      // Check if user is member
      const isMember = await isUserTableMemberDirect(userId, tableId, db)
      if (!isMember) {
        return NextResponse.json({ error: "このテーブルに参加していません" }, { status: 403 })
      }

      const [previous] = await db
        .select()
        .from(orderRequests)
        .where(and(eq(orderRequests.tableId, tableId), eq(orderRequests.requestId, requestId)))
      if (previous) {
        if (previous.createdByUserId !== userId || previous.payloadHash !== payloadHash) {
          return NextResponse.json(
            {
              error:
                "同じ送信の内容が変更されています。一覧を確認してから新しい注文として追加してください。",
            },
            { status: 409 },
          )
        }
        // 登録したあとに一部が消されたり、シェアする人が替わったりしていても、残りがあれば登録済みとして返す。
        // 登録していないと答えると、同じ内容をもう一度登録できてしまい、残りの分が二重になる。
        const sharedGroups = db
          .select({ id: orders.sharedGroupId })
          .from(orders)
          .where(inArray(orders.id, previous.orderIds))
        const saved = await db
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.tableId, tableId),
              isNull(orders.deletedAt),
              or(
                inArray(orders.id, previous.orderIds),
                inArray(orders.sharedGroupId, sharedGroups),
              ),
            ),
          )
        if (!saved.length) {
          return NextResponse.json(
            {
              error:
                "この注文は送信後に削除されています。一覧を確認してください。再送による追加は行っていません。",
            },
            { status: 409 },
          )
        }
        return NextResponse.json({ success: true, replayed: true, data: saved })
      }

      if (
        options.expectedBillingVersion !== undefined &&
        options.expectedBillingVersion !== table.billingVersion
      ) {
        return NextResponse.json(
          {
            error:
              "税・お通し・チャージの設定がプレビューのあとに変わりました。もう一度プレビューしてください。",
            code: "stale_preview",
          },
          { status: 409 },
        )
      }

      // 全ての member_id / member_ids が同じテーブルに属していることを保証する。
      // これがないと、自分のメンバーで注文しているふりをして、他テーブルのメンバーに送金が回る。
      const referencedMemberIds = Array.from(
        new Set(ordersList.flatMap(o => [o.member_id, ...(o.member_ids ?? [])]).filter(Boolean)),
      )
      if (referencedMemberIds.length > 0) {
        const membersInTable = await db
          .select()
          .from(tableMembers)
          .where(
            and(eq(tableMembers.tableId, tableId), inArray(tableMembers.id, referencedMemberIds)),
          )
        if (membersInTable.length !== referencedMemberIds.length) {
          return NextResponse.json(
            { error: "参加者が変わりました。注文する人を選び直してください。" },
            { status: 400 },
          )
        }
      }

      try {
        for (const input of ordersList) {
          if (input.billing_version !== undefined && input.billing_version !== table.billingVersion)
            return NextResponse.json(
              {
                error:
                  "税・お通し・チャージの設定が変更されています。最新の設定を確認してください。",
              },
              { status: 409 },
            )
          if (input.menu_item_id) {
            const [item] = await db
              .select()
              .from(menuItems)
              .where(
                and(
                  eq(menuItems.id, input.menu_item_id),
                  eq(menuItems.tableId, tableId),
                  isNull(menuItems.deletedAt),
                ),
              )
            if (
              !item ||
              item.version !== input.menu_version ||
              input.billing_version !== table.billingVersion
            )
              return NextResponse.json(
                {
                  error:
                    "メニューまたは税の設定が変更されています。最新の内容を確認してから追加してください。",
                },
                { status: 409 },
              )
            input.item_name = item.name
            input.unit_price = item.unitPrice
          }
        }
        const active = await db
          .select({ total: orders.lineTotal })
          .from(orders)
          .where(and(eq(orders.tableId, tableId), isNull(orders.deletedAt)))
        calculateBill(
          active.reduce((sum, row) => sum + row.total, 0) +
            ordersList.reduce((sum, row) => sum + orderTotal(row.unit_price, row.quantity), 0),
          table.billingSettings,
          await participantCount(db, tableId),
        )
        // Expand orders with member_ids into individual orders with shared_group_id
        const expandedOrders: (OrderInsertPayload & {
          line_total: number
          sourceUnitPrice: number
          sourceQuantity: number
        })[] = []
        for (const input of ordersList) {
          const order = {
            ...input,
            line_total: orderTotal(input.unit_price, input.quantity),
            sourceUnitPrice: input.unit_price,
            sourceQuantity: input.quantity,
          }
          if (order.member_ids && order.member_ids.length > 1) {
            const groupId = randomUUID()
            const amounts = allocateYen(
              order.line_total,
              order.member_ids.map(() => 1),
            )
            for (let i = 0; i < order.member_ids.length; i++) {
              expandedOrders.push({
                ...order,
                member_id: order.member_ids[i],
                line_total: amounts[i],
                unit_price: amounts[i],
                quantity: 1,
                shared_group_id: groupId,
              })
            }
          } else {
            expandedOrders.push({ ...order, shared_group_id: undefined, is_shared: false })
          }
        }

        const ordersToInsert = expandedOrders.map(order => ({
          tableId: order.table_id,
          memberId: order.member_id,
          itemName: order.item_name,
          unitPrice: order.unit_price,
          quantity: order.quantity,
          lineTotal: order.line_total,
          isShared: !!order.shared_group_id,
          sharedGroupId: order.shared_group_id ?? null,
          menuItemId: order.menu_item_id ?? null,
          sourceUnitPrice: order.sourceUnitPrice,
          sourceQuantity: order.sourceQuantity,
          createdByUserId: userId,
        }))

        const insertedOrders = await db.insert(orders).values(ordersToInsert).returning()
        await db.insert(orderRequests).values({
          tableId,
          requestId,
          createdByUserId: userId,
          payloadHash,
          orderIds: insertedOrders.map(order => order.id),
        })
        return NextResponse.json({ success: true, data: insertedOrders })
      } catch (error) {
        console.error("Order creation error:", {
          type: error instanceof Error ? error.name : "UnknownError",
        })
        return NextResponse.json(
          { error: "注文を保存できませんでした。金額と数量を確認して、もう一度お試しください。" },
          { status: 400 },
        )
      }
    },
    userId,
  )
}

export const sharedOrderEditSchema = z
  .object({
    tableId: z.string().uuid(),
    sharedGroupId: z.string().uuid(),
    expected: z
      .array(z.object({ id: z.string().uuid(), updatedAt: z.string().datetime({ offset: true }) }))
      .min(1)
      .max(100),
    itemName: z.string().trim().max(200),
    totalAmount: z.number().int().min(0).max(MAX_ORDER_TOTAL),
    sourceUnitPrice: z.number().int().min(0).max(10_000_000).optional(),
    sourceQuantity: z.number().int().min(1).max(10000).optional(),
  })
  .strict()

// A shared dish is one edit. Validate the whole group before writing any row. Any participant may edit it.
export async function updateSharedOrder(
  userId: string,
  data: z.infer<typeof sharedOrderEditSchema>,
) {
  if (
    (data.sourceUnitPrice === undefined) !== (data.sourceQuantity === undefined) ||
    (data.sourceUnitPrice !== undefined &&
      data.sourceUnitPrice * data.sourceQuantity! !== data.totalAmount)
  )
    return NextResponse.json({ error: "単価・数量・合計が一致していません" }, { status: 400 })
  return tableWrite(
    data.tableId,
    "order:updated",
    async tx => {
      const [member] = await tx
        .select({ id: tableMembers.id })
        .from(tableMembers)
        .where(and(eq(tableMembers.tableId, data.tableId), eq(tableMembers.userId, userId)))
      if (!member)
        return NextResponse.json({ error: "この会計の参加者ではありません" }, { status: 403 })
      const group = await tx
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.tableId, data.tableId),
            eq(orders.sharedGroupId, data.sharedGroupId),
            isNull(orders.deletedAt),
          ),
        )
        .orderBy(orders.id)
      if (!group.length)
        return NextResponse.json({ error: "シェアした注文が見つかりません" }, { status: 404 })
      if (
        data.expected.length !== group.length ||
        new Set(data.expected.map(o => o.id)).size !== group.length ||
        group.some(order => {
          const expected = data.expected.find(o => o.id === order.id)
          return !expected || new Date(expected.updatedAt).getTime() !== order.updatedAt.getTime()
        })
      )
        return NextResponse.json(
          {
            error: "注文が更新されています。一覧を確認してからやり直してください。",
          },
          { status: 409 },
        )
      const amounts = allocateYen(
        data.totalAmount,
        group.map(() => 1),
      )
      const [billingTable] = await tx
        .select({ billing: tables.billingSettings })
        .from(tables)
        .where(eq(tables.id, data.tableId))
      const active = await tx
        .select({ id: orders.id, total: orders.lineTotal })
        .from(orders)
        .where(and(eq(orders.tableId, data.tableId), isNull(orders.deletedAt)))
      const groupIds = new Set(group.map(order => order.id))
      try {
        calculateBill(
          active.reduce(
            (sum, row) => sum + (groupIds.has(row.id) ? 0 : row.total),
            data.totalAmount,
          ),
          billingTable?.billing,
          await participantCount(tx, data.tableId),
        )
      } catch {
        return NextResponse.json({ error: "会計の合計額が対応範囲を超えています" }, { status: 400 })
      }
      const updated = []
      for (let i = 0; i < group.length; i++) {
        const [row] = await tx
          .update(orders)
          .set({
            itemName: data.itemName || null,
            unitPrice: amounts[i],
            quantity: 1,
            lineTotal: amounts[i],
            sourceUnitPrice: data.sourceUnitPrice ?? null,
            sourceQuantity: data.sourceQuantity ?? null,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, group[i].id))
          .returning()
        updated.push(row)
      }
      return NextResponse.json({ success: true, data: updated })
    },
    userId,
  )
}

const sharedExpected = z
  .array(z.object({ id: z.string().uuid(), updatedAt: z.string().datetime({ offset: true }) }))
  .min(1)
  .max(100)
export const sharedOrderMembersSchema = z
  .object({
    tableId: z.string().uuid(),
    sharedGroupId: z.string().uuid(),
    expected: sharedExpected,
    memberIds: z.array(z.string().uuid()).min(2).max(100),
  })
  .strict()
export const sharedOrderDeleteSchema = z
  .object({
    tableId: z.string().uuid(),
    sharedGroupId: z.string().uuid(),
    expected: sharedExpected,
  })
  .strict()

type SharedTx = Parameters<Parameters<typeof tableWrite>[2]>[0]
// シェアした料理の全行を、参加者であることと版を確かめてから返す。updateSharedOrder と同じ条件。
async function loadSharedGroup(
  tx: SharedTx,
  userId: string,
  data: { tableId: string; sharedGroupId: string; expected: { id: string; updatedAt: string }[] },
) {
  const [member] = await tx
    .select({ id: tableMembers.id })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, data.tableId), eq(tableMembers.userId, userId)))
  if (!member)
    return {
      error: NextResponse.json({ error: "この会計の参加者ではありません" }, { status: 403 }),
    }
  const group = await tx
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.tableId, data.tableId),
        eq(orders.sharedGroupId, data.sharedGroupId),
        isNull(orders.deletedAt),
      ),
    )
    .orderBy(orders.createdAt, orders.id)
  if (!group.length)
    return {
      error: NextResponse.json({ error: "シェアした注文が見つかりません" }, { status: 404 }),
    }
  if (
    data.expected.length !== group.length ||
    new Set(data.expected.map(o => o.id)).size !== group.length ||
    group.some(order => {
      const expected = data.expected.find(o => o.id === order.id)
      return !expected || new Date(expected.updatedAt).getTime() !== order.updatedAt.getTime()
    })
  )
    return {
      error: NextResponse.json(
        {
          error: "注文が更新されています。一覧を確認してからやり直してください。",
          code: "stale_order",
        },
        { status: 409 },
      ),
    }
  return { group }
}

/** シェアする人を組み替える。合計はそのまま、新しい人数で割り直す。外れた人の行は消し、加わった人の行を足す。 */
export async function reassignSharedOrder(
  userId: string,
  data: z.infer<typeof sharedOrderMembersSchema>,
) {
  if (new Set(data.memberIds).size !== data.memberIds.length)
    return NextResponse.json({ error: "シェアする人が重複しています" }, { status: 400 })
  return tableWrite(
    data.tableId,
    "order:updated",
    async tx => {
      const loaded = await loadSharedGroup(tx, userId, data)
      if (loaded.error) return loaded.error
      const group = loaded.group
      const members = await tx
        .select({ id: tableMembers.id })
        .from(tableMembers)
        .where(
          and(eq(tableMembers.tableId, data.tableId), inArray(tableMembers.id, data.memberIds)),
        )
      if (members.length !== data.memberIds.length)
        return NextResponse.json(
          { error: "参加者が変わりました。注文する人を選び直してください。" },
          { status: 400 },
        )
      const total = group.reduce((sum, row) => sum + row.lineTotal, 0)
      const amounts = allocateYen(
        total,
        data.memberIds.map(() => 1),
      )
      const first = group[0]
      const byMember = new Map(group.map(row => [row.memberId, row]))
      const now = new Date()
      const saved = []
      // 使う行だけを残す。同じ人の行が2つあるときも、余った行を消さないと合計が増える。
      const kept = new Set(data.memberIds.map(id => byMember.get(id)?.id))
      for (const row of group) {
        if (!kept.has(row.id))
          await tx
            .update(orders)
            .set({ deletedAt: now, updatedAt: now })
            .where(eq(orders.id, row.id))
      }
      for (let i = 0; i < data.memberIds.length; i++) {
        const existing = byMember.get(data.memberIds[i])
        const values = { unitPrice: amounts[i], quantity: 1, lineTotal: amounts[i], updatedAt: now }
        const [row] = existing
          ? await tx.update(orders).set(values).where(eq(orders.id, existing.id)).returning()
          : await tx
              .insert(orders)
              .values({
                ...values,
                tableId: data.tableId,
                memberId: data.memberIds[i],
                itemName: first.itemName,
                isShared: true,
                sharedGroupId: data.sharedGroupId,
                menuItemId: first.menuItemId,
                sourceUnitPrice: first.sourceUnitPrice,
                sourceQuantity: first.sourceQuantity,
                createdByUserId: userId,
              })
              .returning()
        saved.push(row)
      }
      return NextResponse.json({ success: true, data: saved })
    },
    userId,
  )
}

/**
 * 同じ会計の参加者 from を to にまとめるときに、from の注文を to へ移す（ゲストの引き継ぎ、会員の統合）。
 * シェアした料理は1人1行にする。2人とも加わっていた料理は1行に合算し、ほかの人の負担額は変えない。
 * 1人1行はデータベースの制約でもあるので、余った行を消してから、最後に注文の持ち主を書き換える。
 * 会計の行をロックしてから呼ぶ。
 */
export async function moveMemberOrders(tx: SharedTx, fromId: string, toId: string) {
  const shares = await tx
    .select()
    .from(orders)
    .where(
      and(
        inArray(orders.memberId, [fromId, toId]),
        isNotNull(orders.sharedGroupId),
        isNull(orders.deletedAt),
      ),
    )
    .orderBy(orders.createdAt, orders.id)
  const dishes = new Map<string, typeof shares>()
  for (const row of shares)
    dishes.set(row.sharedGroupId!, [...(dishes.get(row.sharedGroupId!) ?? []), row])
  const now = new Date()
  for (const [sharedGroupId, [kept, ...extra]] of dishes) {
    if (!extra.length) continue
    const lineTotal = extra.reduce((sum, row) => sum + row.lineTotal, kept.lineTotal)
    await tx
      .update(orders)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        inArray(
          orders.id,
          extra.map(row => row.id),
        ),
      )
    const [other] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.sharedGroupId, sharedGroupId),
          ne(orders.id, kept.id),
          isNull(orders.deletedAt),
        ),
      )
      .limit(1)
    if (other) {
      await tx
        .update(orders)
        .set({ unitPrice: lineTotal, quantity: 1, lineTotal, updatedAt: now })
        .where(eq(orders.id, kept.id))
      continue
    }
    // シェアする相手がいなくなったので、1人の注文に戻す。
    const { unitPrice, quantity } = sharedOrderSource([
      {
        source_unit_price: kept.sourceUnitPrice,
        source_quantity: kept.sourceQuantity,
        line_total: lineTotal,
      },
    ]) ?? { unitPrice: lineTotal, quantity: 1 }
    await tx
      .update(orders)
      .set({
        unitPrice,
        quantity,
        lineTotal,
        sourceUnitPrice: unitPrice,
        sourceQuantity: quantity,
        isShared: false,
        sharedGroupId: null,
        updatedAt: now,
      })
      .where(eq(orders.id, kept.id))
  }
  await tx.update(orders).set({ memberId: toId }).where(eq(orders.memberId, fromId))
}

/** シェアした料理を、全員分まとめて消す。 */
export async function deleteSharedOrder(
  userId: string,
  data: z.infer<typeof sharedOrderDeleteSchema>,
) {
  return tableWrite(
    data.tableId,
    "order:deleted",
    async tx => {
      const loaded = await loadSharedGroup(tx, userId, data)
      if (loaded.error) return loaded.error
      const now = new Date()
      await tx
        .update(orders)
        .set({ deletedAt: now, updatedAt: now })
        .where(
          inArray(
            orders.id,
            loaded.group.map(row => row.id),
          ),
        )
      return NextResponse.json({ success: true, deleted: loaded.group.length })
    },
    userId,
  )
}

export async function listOrders(userId: string, tableId: string) {
  // Check table access
  const [table] = await db
    .select({ id: tables.id, ownerUserId: tables.ownerUserId, isArchived: tables.isArchived })
    .from(tables)
    .where(eq(tables.id, tableId))
    .limit(1)

  if (table?.isArchived && table.ownerUserId !== userId) {
    return NextResponse.json({ error: "このテーブルはアーカイブされています" }, { status: 403 })
  }

  // Check membership
  const isMember = await isUserTableMemberDirect(userId, tableId)
  const isOwner = table?.ownerUserId === userId

  if (!isMember && !isOwner) {
    return NextResponse.json({ error: "アクセス権限がありません" }, { status: 403 })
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
        // 共有注文の元の単価・数量（編集画面で単価と数量を出すために使う）
        sourceUnitPrice: orders.sourceUnitPrice,
        sourceQuantity: orders.sourceQuantity,
        menuItemId: orders.menuItemId,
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
      .orderBy(desc(orders.createdAt))

    return NextResponse.json({ data: ordersData })
  } catch (error) {
    console.error("Orders fetch error:", {
      type: error instanceof Error ? error.name : "UnknownError",
    })
    return NextResponse.json(
      { error: "注文を読み込めませんでした。もう一度お試しください。" },
      { status: 400 },
    )
  }
}

export const orderUpdatesSchema = z
  .object({
    item_name: z.string().trim().max(200).nullable().optional(),
    unit_price: z.number().int().min(0).max(10_000_000).optional(),
    quantity: z.number().int().min(1).max(10_000).optional(),
    member_id: z.string().uuid().optional(),
    expected_updated_at: z.string().datetime({ offset: true }).optional(),
  })
  .strict()

export type MutateOrderOptions = {
  // MCP 経由の削除では、更新時刻と金額が一致し、共有注文でないことを求める。
  expectedUpdatedAt?: string
  expectedLineTotal?: number
  rejectShared?: boolean
}

export async function mutateOrder(
  userId: string,
  id: string,
  updates: z.infer<typeof orderUpdatesSchema> | null,
  options: MutateOrderOptions = {},
) {
  const remove = updates === null
  const [initial] = await db
    .select({ tableId: orders.tableId })
    .from(orders)
    .where(eq(orders.id, id))
  if (!initial) return NextResponse.json({ error: "注文が見つかりません" }, { status: 404 })
  return tableWrite(
    initial.tableId,
    remove ? "order:deleted" : "order:updated",
    async tx => {
      const [table] = await tx.select().from(tables).where(eq(tables.id, initial.tableId))
      const [caller] = await tx
        .select()
        .from(tableMembers)
        .where(and(eq(tableMembers.tableId, initial.tableId), eq(tableMembers.userId, userId)))
      if (!caller && table.ownerUserId !== userId)
        return NextResponse.json({ error: "参加者ではありません" }, { status: 403 })
      const [order] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, id), isNull(orders.deletedAt)))
      if (!order) return NextResponse.json({ error: "注文が削除されています" }, { status: 404 })
      if (options.rejectShared && order.sharedGroupId)
        return NextResponse.json(
          {
            error:
              "シェアした料理は update_shared_order（金額）・reassign_shared_order（人）・delete_shared_order（削除）を使ってください",
            code: "shared_order",
          },
          { status: 409 },
        )
      if (
        options.expectedUpdatedAt !== undefined &&
        new Date(options.expectedUpdatedAt).getTime() !== order.updatedAt.getTime()
      ) {
        return NextResponse.json(
          {
            error: "注文が更新されています。一覧を確認してからやり直してください。",
            code: "stale_order",
          },
          { status: 409 },
        )
      }
      if (
        options.expectedLineTotal !== undefined &&
        options.expectedLineTotal !== order.lineTotal
      ) {
        return NextResponse.json(
          {
            error: "注文の金額が確認した内容と違います。一覧を確認してからやり直してください。",
            code: "stale_order",
          },
          { status: 409 },
        )
      }
      if (remove && order.sharedGroupId)
        return NextResponse.json(
          { error: "シェアした料理は全員分をまとめて削除してください。" },
          { status: 409 },
        )
      if (remove) {
        await tx
          .update(orders)
          .set({ deletedAt: new Date(), updatedAt: new Date() })
          .where(eq(orders.id, id))
        return NextResponse.json({ success: true })
      }
      if (order.sharedGroupId)
        return NextResponse.json(
          { error: "シェアした注文は、全員分をまとめて変更してください" },
          { status: 409 },
        )
      const data = updates
      if (
        !data.expected_updated_at ||
        new Date(data.expected_updated_at).getTime() !== order.updatedAt.getTime()
      ) {
        return NextResponse.json(
          {
            error:
              "注文が更新されています。一覧を確認して編集し直してください。入力は保持しています。",
          },
          { status: 409 },
        )
      }
      const memberId = data.member_id ?? order.memberId
      if (memberId !== order.memberId) {
        const [target] = await tx
          .select()
          .from(tableMembers)
          .where(and(eq(tableMembers.id, memberId), eq(tableMembers.tableId, order.tableId)))
        if (!target)
          return NextResponse.json({ error: "その参加者はこの会計にいません" }, { status: 400 })
      }
      const unitPrice = data.unit_price ?? order.unitPrice
      const quantity = data.quantity ?? order.quantity
      let lineTotal: number
      try {
        lineTotal = orderTotal(unitPrice, quantity)
        const active = await tx
          .select({ id: orders.id, total: orders.lineTotal })
          .from(orders)
          .where(and(eq(orders.tableId, table.id), isNull(orders.deletedAt)))
        calculateBill(
          active.reduce((sum, row) => sum + (row.id === id ? lineTotal : row.total), 0),
          table.billingSettings,
          await participantCount(tx, table.id),
        )
      } catch {
        return NextResponse.json({ error: "注文の合計額が上限を超えています" }, { status: 400 })
      }
      const [saved] = await tx
        .update(orders)
        .set({
          memberId,
          itemName: data.item_name === undefined ? order.itemName : data.item_name,
          unitPrice,
          quantity,
          lineTotal,
          sourceUnitPrice: unitPrice,
          sourceQuantity: quantity,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, id))
        .returning()
      return NextResponse.json({ success: true, data: saved })
    },
    userId,
  )
}
