import { z } from "zod"
import { createMenuItems, deleteMenuItem, editMenuItem, listMenu } from "@/lib/services/menu"
import { MENU_CATEGORY_MAX } from "@/lib/menu/types"
import { siteOrigin } from "@/lib/oauth/config"
import {
  fail,
  ok,
  read,
  READ_ONLY,
  requestIdFromKey,
  serviceFail,
  type ToolContext,
} from "./context"
import { noUrl, uuid } from "./inputs"
import { activeMenu, menuView, tableRow } from "./bill-view"

// 会計に保存するメニュー。

export function registerGetMenu({ server, actor, run }: ToolContext) {
  server.registerTool(
    "get_menu",
    {
      title: "会計のメニュー",
      description:
        "List the menu saved in a bill, grouped by category, with menuItemId and unit price (in the bill's price mode). Use menuItemId in prepare_orders so the saved name and price are used. Empty until someone saves a menu (save_menu, or in the app).",
      inputSchema: z.object({ billId: uuid }),
      annotations: { ...READ_ONLY, title: "会計のメニュー" },
    },
    async ({ billId }) =>
      run("get_menu", billId, async () => {
        const r = await read(await listMenu(actor.userId, billId))
        if (!r.ok) return serviceFail(r)
        const row = await tableRow(billId)
        const items = await activeMenu(billId)
        return ok({
          billId,
          priceMode: row.billingSettings?.taxMode === "excluded" ? "税抜" : "税込",
          itemCount: items.length,
          categories: menuView(items),
        })
      }),
  )
}

export function registerSaveMenu({ server, actor, run }: ToolContext) {
  server.registerTool(
    "save_menu",
    {
      title: "メニューを保存",
      description: [
        "Save a restaurant menu to a bill so everyone can order by tapping items in the app (and so prepare_orders can use menuItemId).",
        "Typical use: the user sends a photo of a paper menu. Read it and pass the categories exactly as printed (e.g. 一品料理, 飲み物) with each item's name and unit price in integer yen.",
        "If asked to look up a menu and web search is available, verify the branch and official price list, show the source and items, then ask for confirmation before saving. Otherwise ask for a photo.",
        "Prices must be in the bill's price mode (get_bill → billing.taxMode). If the menu shows the other mode, or both, ask the user which to use instead of converting silently.",
        "Skip any item whose price you cannot read and tell the user which ones were skipped; never guess. Do not include set courses or notes that are not orderable items.",
        "mode=append (default) adds items and skips ones already saved with the same name and price. mode=replace clears the saved menu first; orders already recorded are not changed. Ask before replacing.",
      ].join(" "),
      inputSchema: z.object({
        billId: uuid,
        categories: z
          .array(
            z.object({
              name: noUrl(MENU_CATEGORY_MAX)
                .optional()
                .describe("category heading as printed; omit when the menu has none"),
              items: z
                .array(
                  z.object({
                    name: noUrl(200),
                    unitPrice: z.number().int().min(0).max(10_000_000),
                  }),
                )
                .min(1)
                .max(300),
            }),
          )
          .min(1)
          .max(60),
        mode: z.enum(["append", "replace"]).default("append"),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "メニューを保存",
      },
    },
    async args =>
      run("save_menu", args.billId, async () => {
        const row = await tableRow(args.billId)
        if (!row) return fail("会計が見つかりません。", "not_found")
        const items = args.categories.flatMap(c =>
          c.items.map(item => ({
            name: item.name,
            unitPrice: item.unitPrice,
            ...(c.name ? { category: c.name } : {}),
          })),
        )
        if (items.length > 300)
          return fail("1回に保存できるのは300品までです。分けて保存してください。", "invalid")
        const r = await read(
          await createMenuItems(
            actor.userId,
            args.billId,
            {
              requestId: requestIdFromKey(actor.grantId, "menu", JSON.stringify(args)),
              billingVersion: row.billingVersion,
              items,
            },
            { mode: args.mode, skipDuplicates: true, ignoreBillingVersion: true },
          ),
        )
        if (!r.ok) return serviceFail(r)
        const saved = await activeMenu(args.billId)
        return ok(
          {
            billId: args.billId,
            priceMode: row.billingSettings?.taxMode === "excluded" ? "税抜" : "税込",
            replayed: !!r.data.replayed,
            added: r.data.added ?? 0,
            skippedAsDuplicate: r.data.skipped ?? 0,
            removed: r.data.removed ?? 0,
            itemCount: saved.length,
            categories: menuView(saved),
            orderPageUrl: `${siteOrigin()}/group/table/${row.inviteToken}#menu`,
          },
          r.data.replayed
            ? "すでに保存済みでした（二重には保存していません）。"
            : "メニューを保存しました。品名と単価を利用者に見せて、読み違いがないか確かめてもらってください。",
        )
      }),
  )
}

export function registerEditMenuItem({ server, actor, run }: ToolContext) {
  server.registerTool(
    "edit_menu_item",
    {
      title: "メニューの商品を直す",
      description:
        "Fix one item of the saved menu: its name, unit price (integer yen, in the bill's price mode) or category. Pass only what changes; category=null removes the category. Orders already recorded keep their own name and price, so fix those with update_order if needed.",
      inputSchema: z.object({
        billId: uuid,
        menuItemId: uuid,
        name: noUrl(200).optional(),
        unitPrice: z.number().int().min(0).max(10_000_000).optional(),
        category: noUrl(MENU_CATEGORY_MAX).nullable().optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "メニューの商品を直す",
      },
    },
    async args =>
      run("edit_menu_item", args.billId, async () => {
        const access = await read(await listMenu(actor.userId, args.billId))
        if (!access.ok) return serviceFail(access)
        if (args.name === undefined && args.unitPrice === undefined && args.category === undefined)
          return fail("変える項目（name・unitPrice・category）を指定してください。", "invalid")
        const row = await tableRow(args.billId)
        const item = (await activeMenu(args.billId)).find(i => i.id === args.menuItemId)
        if (!item)
          return fail(
            "メニューにその商品がありません。get_menu で確かめてください。",
            "unknown_menu_item",
          )
        const r = await read(
          await editMenuItem(actor.userId, args.billId, {
            id: item.id,
            version: item.version,
            billingVersion: row.billingVersion,
            name: args.name ?? item.name,
            unitPrice: args.unitPrice ?? item.unitPrice,
            ...(args.category !== undefined ? { category: args.category } : {}),
          }),
        )
        if (!r.ok) return serviceFail(r)
        const after = (await activeMenu(args.billId)).find(i => i.id === item.id)
        return ok(
          {
            billId: args.billId,
            menuItemId: item.id,
            before: { name: item.name, unitPrice: item.unitPrice, category: item.category },
            after: after
              ? { name: after.name, unitPrice: after.unitPrice, category: after.category }
              : null,
          },
          "メニューの商品を直しました。すでに登録した注文の品名と金額は変わりません。",
        )
      }),
  )
}

export function registerDeleteMenuItem({ server, actor, run }: ToolContext) {
  server.registerTool(
    "delete_menu_item",
    {
      title: "メニューの商品を消す",
      description:
        "Remove one item from the saved menu, e.g. one that was read wrongly or is not orderable. Orders already recorded are not changed. Confirm the item with the user first. To clear the whole menu, use save_menu with mode=replace.",
      inputSchema: z.object({ billId: uuid, menuItemId: uuid }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
        title: "メニューの商品を消す",
      },
    },
    async ({ billId, menuItemId }) =>
      run("delete_menu_item", billId, async () => {
        const access = await read(await listMenu(actor.userId, billId))
        if (!access.ok) return serviceFail(access)
        const item = (await activeMenu(billId)).find(i => i.id === menuItemId)
        if (!item)
          return fail(
            "メニューにその商品がありません。get_menu で確かめてください。",
            "unknown_menu_item",
          )
        const r = await read(
          await deleteMenuItem(actor.userId, billId, { id: item.id, version: item.version }),
        )
        if (!r.ok) return serviceFail(r)
        return ok(
          {
            billId,
            deleted: { menuItemId: item.id, name: item.name, unitPrice: item.unitPrice },
            itemCount: (await activeMenu(billId)).length,
          },
          "メニューから商品を消しました。",
        )
      }),
  )
}
