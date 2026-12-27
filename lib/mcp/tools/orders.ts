import { z } from "zod"
import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import { calculateBill } from "@/lib/utils/billing"
import { orderTotal } from "@/lib/utils/money"
import { createOrders, listOrders, mutateOrder } from "@/lib/services/orders"
import { listMembers } from "@/lib/services/members"
import type { Actor } from "@/lib/oauth/server"
import { checkConfirmCode, issueConfirmCode, requestIdFromNonce } from "../confirm"
import { audit } from "../audit"
import { fail, ok, read, READ_ONLY, serviceFail, type ToolContext } from "./context"
import { noUrl, uuid } from "./inputs"
import { activeMenu, activeOrderSubtotal, billView, loadMembers, tableRow } from "./bill-view"

// 注文の一覧、登録（プレビューと確定）、変更、削除。

const orderLine = z.object({
  menuItemId: uuid
    .optional()
    .describe(
      "an item saved in the bill's menu (see get_menu). When set, the name and price come from the menu and itemName / unitPrice are ignored.",
    ),
  itemName: noUrl(200)
    .optional()
    .describe("item name as printed or as the user said. Required unless menuItemId is set."),
  unitPrice: z
    .number()
    .int()
    .min(0)
    .max(10_000_000)
    .optional()
    .describe(
      "unit price in integer yen, in the bill's price mode (tax included or excluded). Required unless menuItemId is set.",
    ),
  quantity: z.number().int().min(1).max(10000).default(1),
  memberId: uuid
    .optional()
    .describe("who ordered it. Omit to use the caller. Use get_bill to find memberId."),
  sharedMemberIds: z
    .array(uuid)
    .min(2)
    .max(100)
    .optional()
    .describe(
      "set when several members share one dish; the line total is split evenly with exact yen",
    ),
})

const ordersInput = z.object({
  billId: uuid,
  orders: z.array(orderLine).min(1).max(50),
  expectedOrderSubtotal: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("subtotal printed on the receipt/menu photo for these lines, to cross-check"),
  expectedBillTotal: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("grand total printed on the receipt for the whole bill after adding these lines"),
  allowMismatch: z
    .boolean()
    .default(false)
    .describe("only after the user explicitly accepted a mismatch"),
})

async function prepareOrders(actor: Actor, args: z.infer<typeof ordersInput>) {
  const row = await tableRow(args.billId)
  const t = await read(await listMembers(actor.userId, args.billId))
  if (!t.ok || !row) return { error: serviceFail(t.ok ? { status: 404, data: {} } : t) }
  if (row.isArchived) return { error: fail("アーカイブ済みの会計は変更できません。", "archived") }
  const members = await loadMembers(args.billId)
  const self = members.find(m => m.userId === actor.userId)
  const byId = new Map(members.map(m => [m.id, m]))
  const menu = args.orders.some(o => o.menuItemId)
    ? new Map((await activeMenu(args.billId)).map(item => [item.id, item]))
    : new Map<string, Awaited<ReturnType<typeof activeMenu>>[number]>()
  const lines = []
  for (const o of args.orders) {
    const memberId = o.memberId ?? self?.id
    const shared = o.sharedMemberIds ? [...new Set(o.sharedMemberIds)] : null
    if (!memberId || !byId.has(memberId))
      return {
        error: fail(
          "注文する人がこの会計の参加者にいません。get_bill で memberId を確かめてください。",
          "unknown_member",
        ),
      }
    if (shared && shared.some(id => !byId.has(id)))
      return {
        error: fail("シェアする人の一部がこの会計の参加者にいません。", "unknown_member"),
      }
    // メニューの商品は、保存してある品名と単価を使う。
    const item = o.menuItemId ? menu.get(o.menuItemId) : undefined
    if (o.menuItemId && !item)
      return {
        error: fail(
          "メニューにその商品がありません。get_menu で確かめてください。",
          "unknown_menu_item",
        ),
      }
    const itemName = item?.name ?? o.itemName
    const unitPrice = item?.unitPrice ?? o.unitPrice
    if (itemName === undefined || unitPrice === undefined)
      return {
        error: fail(
          "品名と単価を指定するか、メニューの商品（menuItemId）を指定してください。",
          "invalid",
        ),
      }
    lines.push({
      itemName,
      unitPrice,
      quantity: o.quantity,
      lineTotal: orderTotal(unitPrice, o.quantity),
      memberId,
      memberName: byId.get(memberId)!.displayName,
      sharedWith: shared?.map(id => byId.get(id)!.displayName) ?? null,
      menuItemId: item?.id ?? null,
      menuVersion: item?.version ?? null,
    })
  }
  const linesSubtotal = lines.reduce((s, l) => s + l.lineTotal, 0)
  const before = calculateBill(
    await activeOrderSubtotal(args.billId),
    row.billingSettings,
    members.length,
  )
  const after = calculateBill(
    before.orderSubtotal + linesSubtotal,
    row.billingSettings,
    members.length,
  )
  const mismatch = {
    orderSubtotal:
      args.expectedOrderSubtotal !== undefined && args.expectedOrderSubtotal !== linesSubtotal
        ? { expected: args.expectedOrderSubtotal, calculated: linesSubtotal }
        : null,
    billTotal:
      args.expectedBillTotal !== undefined && args.expectedBillTotal !== after.totalAmount
        ? { expected: args.expectedBillTotal, calculated: after.totalAmount }
        : null,
  }
  return {
    row,
    lines,
    linesSubtotal,
    before,
    after,
    mismatch,
    hasMismatch: !!(mismatch.orderSubtotal || mismatch.billTotal),
  }
}

// 税の設定の版と、使うメニューの商品の版。プレビューのあとにどちらかが変わったら確定させない。
const confirmState = (
  row: { billingVersion: number },
  lines: { menuItemId: string | null; menuVersion: number | null }[] = [],
) =>
  `billing:${row.billingVersion}` +
  lines
    .filter(l => l.menuItemId)
    .map(l => `|${l.menuItemId}@${l.menuVersion}`)
    .join("")

export function registerListOrders({ server, actor, run }: ToolContext) {
  server.registerTool(
    "list_orders",
    {
      title: "注文の一覧",
      description:
        "List active orders of a bill with orderId, member, item, unit price, quantity, line total and updatedAt (needed for update_order / delete_order). Shared dishes have the same sharedGroupId.",
      inputSchema: z.object({ billId: uuid }),
      annotations: { ...READ_ONLY, title: "注文の一覧" },
    },
    async ({ billId }) =>
      run("list_orders", billId, async () => {
        const r = await read(await listOrders(actor.userId, billId))
        if (!r.ok) return serviceFail(r)
        const row = await tableRow(billId)
        const members = await loadMembers(billId)
        const byId = new Map(members.map(m => [m.id, m]))
        const list = (r.data.data as Record<string, unknown>[]) ?? []
        const subtotal = list.reduce((s, o) => s + Number(o.lineTotal), 0)
        return ok({
          billId,
          orders: list.map(o => {
            const m = byId.get(String(o.memberId))
            return {
              orderId: o.id,
              memberId: o.memberId,
              memberName: m?.displayName ?? null,
              itemName: o.itemName,
              unitPrice: o.unitPrice,
              quantity: o.quantity,
              lineTotal: o.lineTotal,
              sharedGroupId: o.sharedGroupId,
              sharedOriginalUnitPrice: o.sharedGroupId ? o.sourceUnitPrice : undefined,
              sharedOriginalQuantity: o.sharedGroupId ? o.sourceQuantity : undefined,
              updatedAt: o.updatedAt,
              canEdit: !o.sharedGroupId,
            }
          }),
          totals: billView(calculateBill(subtotal, row.billingSettings, members.length)),
        })
      }),
  )
}

export function registerPrepareOrders({ server, actor, run }: ToolContext) {
  server.registerTool(
    "prepare_orders",
    {
      title: "注文の登録をプレビュー",
      description:
        "Check orders before saving (e.g. read from a receipt or menu photo): line totals, the bill total after adding them in the bill's tax mode, and a cross-check against printed totals. Show the preview to the user. Returns confirmCode for commit_orders unless the totals mismatch (set allowMismatch only after the user accepts it). Never guess unreadable prices.",
      inputSchema: ordersInput,
      annotations: { ...READ_ONLY, title: "注文の登録をプレビュー" },
    },
    async args =>
      run("prepare_orders", args.billId, async () => {
        const p = await prepareOrders(actor, args)
        if ("error" in p) return p.error!
        const blocked = p.hasMismatch && !args.allowMismatch
        return ok(
          {
            billId: args.billId,
            priceMode: p.row.billingSettings?.taxMode === "excluded" ? "税抜" : "税込",
            lines: p.lines,
            linesSubtotal: p.linesSubtotal,
            billBefore: billView(p.before),
            billAfter: billView(p.after),
            mismatch: p.mismatch,
            confirmCode: blocked
              ? null
              : issueConfirmCode({
                  kind: "orders",
                  grantId: actor.grantId,
                  tableId: args.billId,
                  input: args,
                  state:
                    confirmState(p.row, p.lines) +
                    `|fees:${p.before.coverSubtotal}:${p.before.chargeSubtotal}`,
                }),
          },
          blocked
            ? "印字された合計と計算が一致しません。行を見直すか、利用者が差を承知したうえで allowMismatch を付けてやり直してください。"
            : "この内容を利用者に見せ、了承を得てから commit_orders を呼んでください。",
        )
      }),
  )
}

export function registerCommitOrders({ server, actor, run }: ToolContext) {
  server.registerTool(
    "commit_orders",
    {
      title: "注文を登録",
      description:
        "Save the orders previewed by prepare_orders. Pass exactly the same input plus confirmCode. Retrying with the same confirmCode does not add the orders twice.",
      inputSchema: ordersInput.extend({ confirmCode: z.string().min(10).max(100) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        title: "注文を登録",
      },
    },
    async ({ confirmCode, ...args }) =>
      run("commit_orders", args.billId, async () => {
        const row = await tableRow(args.billId)
        if (!row) return fail("会計が見つかりません。", "not_found")
        const p = await prepareOrders(actor, args)
        if ("error" in p) return p.error!
        const check = checkConfirmCode(confirmCode, {
          kind: "orders",
          grantId: actor.grantId,
          tableId: args.billId,
          input: args,
          state:
            confirmState(p.row, p.lines) +
            `|fees:${p.before.coverSubtotal}:${p.before.chargeSubtotal}`,
        })
        if (!check.ok)
          return fail(
            check.reason === "expired"
              ? "確認コードの期限が切れました。prepare_orders からやり直してください。"
              : "プレビューのあとに内容・メニュー・追加料金・税の設定のどれかが変わりました。prepare_orders からやり直してください。",
            "stale_preview",
          )
        const body = {
          requestId: requestIdFromNonce(actor.grantId, check.nonce),
          orders: args.orders.map((o, i) => {
            const line = p.lines[i]
            return {
              table_id: args.billId,
              member_id: line.memberId,
              ...(o.sharedMemberIds
                ? { member_ids: [...new Set(o.sharedMemberIds)], is_shared: true }
                : {}),
              item_name: line.itemName,
              unit_price: line.unitPrice,
              quantity: o.quantity,
              ...(line.menuItemId
                ? {
                    menu_item_id: line.menuItemId,
                    menu_version: line.menuVersion!,
                    billing_version: p.row.billingVersion,
                  }
                : {}),
            }
          }),
        }
        const r = await read(
          await createOrders(actor.userId, body, { expectedBillingVersion: row.billingVersion }),
        )
        if (!r.ok) return serviceFail(r)
        const saved = (r.data.data as { id: string }[]) ?? []
        await audit(
          actor,
          "commit_orders:saved",
          r.data.replayed ? "replayed" : "saved",
          args.billId,
          saved.map(s => s.id),
        )
        return ok(
          {
            billId: args.billId,
            savedOrderIds: saved.map(s => s.id),
            replayed: !!r.data.replayed,
            billAfter: billView(p.after),
          },
          r.data.replayed
            ? "すでに登録済みでした（二重には登録していません）。"
            : "注文を登録しました。",
        )
      }),
  )
}

export function registerUpdateOrder({ server, actor, run }: ToolContext) {
  server.registerTool(
    "update_order",
    {
      title: "注文を直す",
      description:
        "Change one order's item name, unit price, quantity or who ordered it. Read updatedAt from list_orders first; if someone changed the order in the meantime the update is rejected. For shared dishes use update_shared_order.",
      inputSchema: z.object({
        orderId: uuid,
        expectedUpdatedAt: z.string().datetime({ offset: true }),
        itemName: noUrl(200).optional(),
        unitPrice: z.number().int().min(0).max(10_000_000).optional(),
        quantity: z.number().int().min(1).max(10000).optional(),
        memberId: uuid.optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "注文を直す",
      },
    },
    async args => {
      const [o] = await db
        .select({ tableId: orders.tableId })
        .from(orders)
        .where(eq(orders.id, args.orderId))
      return run("update_order", o?.tableId ?? null, async () => {
        const r = await read(
          await mutateOrder(
            actor.userId,
            args.orderId,
            {
              item_name: args.itemName,
              unit_price: args.unitPrice,
              quantity: args.quantity,
              member_id: args.memberId,
              expected_updated_at: args.expectedUpdatedAt,
            },
            { rejectShared: true },
          ),
        )
        if (!r.ok) return serviceFail(r)
        const s = r.data.data as Record<string, unknown>
        return ok(
          {
            orderId: s.id,
            itemName: s.itemName,
            unitPrice: s.unitPrice,
            quantity: s.quantity,
            lineTotal: s.lineTotal,
            memberId: s.memberId,
            updatedAt: s.updatedAt,
          },
          "注文を直しました。",
        )
      })
    },
  )
}

export function registerDeleteOrder({ server, actor, run }: ToolContext) {
  server.registerTool(
    "delete_order",
    {
      title: "注文を消す",
      description:
        "Delete one order. Pass updatedAt and lineTotal from list_orders; if they no longer match, nothing is deleted. For shared dishes use delete_shared_order.",
      inputSchema: z.object({
        orderId: uuid,
        expectedUpdatedAt: z.string().datetime({ offset: true }),
        expectedLineTotal: z.number().int().min(0),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
        title: "注文を消す",
      },
    },
    async args => {
      const [o] = await db
        .select({ tableId: orders.tableId })
        .from(orders)
        .where(eq(orders.id, args.orderId))
      return run("delete_order", o?.tableId ?? null, async () => {
        const r = await read(
          await mutateOrder(actor.userId, args.orderId, null, {
            expectedUpdatedAt: args.expectedUpdatedAt,
            expectedLineTotal: args.expectedLineTotal,
            rejectShared: true,
          }),
        )
        if (!r.ok) return serviceFail(r)
        return ok({ orderId: args.orderId, deleted: true }, "注文を消しました。")
      })
    },
  )
}
