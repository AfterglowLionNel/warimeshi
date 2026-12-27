import { z } from "zod"
import { and, eq, isNull } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import { orderTotal } from "@/lib/utils/money"
import { deleteSharedOrder, reassignSharedOrder, updateSharedOrder } from "@/lib/services/orders"
import { fail, ok, read, serviceFail, type ToolContext } from "./context"
import { noUrl, uuid } from "./inputs"
import { loadMembers } from "./bill-view"

// シェアした料理は、1人1行に分けて保存した注文をまとめて直す。

const sharedRows = z
  .array(z.object({ orderId: uuid, updatedAt: z.string().datetime({ offset: true }) }))
  .min(1)
  .max(100)

export function registerUpdateSharedOrder({ server, actor, run }: ToolContext) {
  server.registerTool(
    "update_shared_order",
    {
      title: "シェアした料理を直す",
      description:
        "Change a shared dish (rows with the same sharedGroupId in list_orders): item name, unit price and quantity, or the total. The total is re-split evenly in exact yen among the same members. Pass every row's orderId and updatedAt from list_orders; if any row changed in the meantime nothing is saved. To change who shares the dish use reassign_shared_order; to remove it use delete_shared_order.",
      inputSchema: z.object({
        billId: uuid,
        sharedGroupId: uuid,
        expected: z
          .array(z.object({ orderId: uuid, updatedAt: z.string().datetime({ offset: true }) }))
          .min(1)
          .max(100),
        itemName: noUrl(200).optional(),
        unitPrice: z.number().int().min(0).max(10_000_000).optional(),
        quantity: z.number().int().min(1).max(10000).optional(),
        totalAmount: z
          .number()
          .int()
          .min(0)
          .max(100_000_000)
          .optional()
          .describe("use only when the receipt shows a total without unit price"),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "シェアした料理を直す",
      },
    },
    async args =>
      run("update_shared_order", args.billId, async () => {
        const group = await db
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.tableId, args.billId),
              eq(orders.sharedGroupId, args.sharedGroupId),
              isNull(orders.deletedAt),
            ),
          )
          .orderBy(orders.id)
        if (!group.length)
          return fail(
            "シェアした料理が見つかりません。list_orders で確かめてください。",
            "not_found",
          )
        if (
          args.totalAmount !== undefined &&
          (args.unitPrice !== undefined || args.quantity !== undefined)
        )
          return fail("合計か単価・数量のどちらか一方を指定してください。", "invalid")
        const first = group[0]
        const currentTotal = group.reduce((s, o) => s + o.lineTotal, 0)
        const unit = args.unitPrice ?? first.sourceUnitPrice ?? undefined
        const qty = args.quantity ?? first.sourceQuantity ?? undefined
        const useSource = args.totalAmount === undefined && unit !== undefined && qty !== undefined
        if (
          args.totalAmount === undefined &&
          (args.unitPrice !== undefined || args.quantity !== undefined) &&
          !useSource
        )
          return fail(
            "元の単価と数量が分からないため、合計（totalAmount）で指定してください。",
            "invalid",
          )
        const totalAmount = args.totalAmount ?? (useSource ? orderTotal(unit!, qty!) : currentTotal)
        const r = await read(
          await updateSharedOrder(actor.userId, {
            tableId: args.billId,
            sharedGroupId: args.sharedGroupId,
            expected: args.expected.map(e => ({ id: e.orderId, updatedAt: e.updatedAt })),
            itemName: args.itemName ?? first.itemName ?? "",
            totalAmount,
            ...(useSource ? { sourceUnitPrice: unit, sourceQuantity: qty } : {}),
          }),
        )
        if (!r.ok) return serviceFail(r)
        const rows = (r.data.data as Record<string, unknown>[]) ?? []
        return ok(
          {
            billId: args.billId,
            sharedGroupId: args.sharedGroupId,
            itemName: rows[0]?.itemName ?? null,
            totalAmount,
            perMember: rows.map(o => ({
              orderId: o.id,
              memberId: o.memberId,
              lineTotal: o.lineTotal,
              updatedAt: o.updatedAt,
            })),
          },
          "シェアした料理を直しました。",
        )
      }),
  )
}

export function registerReassignSharedOrder({ server, actor, run }: ToolContext) {
  server.registerTool(
    "reassign_shared_order",
    {
      title: "シェアする人を変える",
      description:
        "Change who shares a dish (rows with the same sharedGroupId in list_orders). The dish total stays the same and is re-split evenly in exact yen among memberIds (at least two; use update_order-style single orders for one person by deleting the shared dish and adding a normal order). Pass every row's orderId and updatedAt from list_orders. Tell the user each person's new share.",
      inputSchema: z.object({
        billId: uuid,
        sharedGroupId: uuid,
        expected: sharedRows,
        memberIds: z
          .array(uuid)
          .min(2)
          .max(100)
          .describe("everyone who shares the dish after the change"),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "シェアする人を変える",
      },
    },
    async args =>
      run("reassign_shared_order", args.billId, async () => {
        const r = await read(
          await reassignSharedOrder(actor.userId, {
            tableId: args.billId,
            sharedGroupId: args.sharedGroupId,
            expected: args.expected.map(e => ({ id: e.orderId, updatedAt: e.updatedAt })),
            memberIds: [...new Set(args.memberIds)],
          }),
        )
        if (!r.ok) return serviceFail(r)
        const rows = (r.data.data as Record<string, unknown>[]) ?? []
        const names = new Map((await loadMembers(args.billId)).map(m => [m.id, m.displayName]))
        return ok(
          {
            billId: args.billId,
            sharedGroupId: args.sharedGroupId,
            itemName: rows[0]?.itemName ?? null,
            totalAmount: rows.reduce((s, o) => s + Number(o.lineTotal), 0),
            perMember: rows.map(o => ({
              orderId: o.id,
              memberId: o.memberId,
              memberName: names.get(String(o.memberId)) ?? null,
              lineTotal: o.lineTotal,
              updatedAt: o.updatedAt,
            })),
          },
          "シェアする人を変えました。",
        )
      }),
  )
}

export function registerDeleteSharedOrder({ server, actor, run }: ToolContext) {
  server.registerTool(
    "delete_shared_order",
    {
      title: "シェアした料理を消す",
      description:
        "Delete a whole shared dish (every row with the same sharedGroupId). Pass every row's orderId and updatedAt from list_orders; if any row changed in the meantime nothing is deleted. Confirm the dish with the user first.",
      inputSchema: z.object({ billId: uuid, sharedGroupId: uuid, expected: sharedRows }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
        title: "シェアした料理を消す",
      },
    },
    async args =>
      run("delete_shared_order", args.billId, async () => {
        const r = await read(
          await deleteSharedOrder(actor.userId, {
            tableId: args.billId,
            sharedGroupId: args.sharedGroupId,
            expected: args.expected.map(e => ({ id: e.orderId, updatedAt: e.updatedAt })),
          }),
        )
        if (!r.ok) return serviceFail(r)
        return ok(
          { billId: args.billId, sharedGroupId: args.sharedGroupId, deletedRows: r.data.deleted },
          "シェアした料理を消しました。",
        )
      }),
  )
}
