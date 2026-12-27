import "server-only"
import { NextResponse } from "next/server"
import { createHash } from "node:crypto"
import { z } from "zod"
import { and, eq, isNull, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { menuItems, menuRequests } from "@/lib/db/schema"
import { tableWrite } from "@/lib/db/table-write"
import { menuAccess } from "@/lib/menu/access"
import { menuItemInputSchema } from "@/lib/menu/types"

// Web のメニュー API と MCP の save_menu が同じ保存・版の確認・再送の扱いを使うための処理。

const versionSchema = z.number().int().min(0)
export const menuCreateSchema = z
  .object({
    requestId: z.string().uuid(),
    billingVersion: versionSchema,
    items: z.array(menuItemInputSchema).min(1).max(300),
  })
  .strict()
export const menuEditSchema = menuItemInputSchema
  .extend({ id: z.string().uuid(), version: versionSchema, billingVersion: versionSchema })
  .strict()
export const menuDeleteSchema = z.object({ id: z.string().uuid(), version: versionSchema }).strict()
export const MENU_MAX_ITEMS = 1000

const forbidden = () =>
  NextResponse.json({ error: "このテーブルのメニューは操作できません。" }, { status: 403 })
const clean = (category?: string | null) => category?.trim() || null

export async function listMenu(userId: string, tableId: string) {
  const table = await menuAccess(tableId, userId)
  if (!table) return forbidden()
  const items = await db
    .select({
      id: menuItems.id,
      name: menuItems.name,
      unitPrice: menuItems.unitPrice,
      category: menuItems.category,
      version: menuItems.version,
    })
    .from(menuItems)
    .where(and(eq(menuItems.tableId, tableId), isNull(menuItems.deletedAt)))
    .orderBy(menuItems.sortOrder, menuItems.createdAt, menuItems.id)
  return NextResponse.json(
    { items, billingVersion: table.billingVersion },
    { headers: { "Cache-Control": "no-store" } },
  )
}

export type SaveMenuOptions = {
  // replace: いまのメニューを消してから入れる。append: 同じ名前と単価の商品は足さない（MCP の save_menu 用）。
  mode?: "append" | "replace"
  skipDuplicates?: boolean
  // MCP では AI が税の版を知らないので、保存時点の版をそのまま使う。
  ignoreBillingVersion?: boolean
}

export async function createMenuItems(
  userId: string,
  tableId: string,
  raw: unknown,
  options: SaveMenuOptions = {},
) {
  const parsed = menuCreateSchema.safeParse(raw)
  if (!parsed.success)
    return NextResponse.json(
      { error: "商品名を入力し、単価は0〜10,000,000円の整数で入力してください。" },
      { status: 400 },
    )
  const data = parsed.data
  return tableWrite(
    tableId,
    "menu:updated",
    async tx => {
      const table = await menuAccess(tableId, userId, tx)
      if (!table) return forbidden()
      // 追加だけの保存は、従来と同じ内容で要約を作る（以前の再送用の記録と突き合わせられるように）。
      const hash = createHash("sha256")
        .update(JSON.stringify(options.mode === "replace" ? { ...data, mode: "replace" } : data))
        .digest("hex")
      const [previous] = await tx
        .select()
        .from(menuRequests)
        .where(and(eq(menuRequests.tableId, tableId), eq(menuRequests.requestId, data.requestId)))
      if (previous) {
        if (previous.userId !== userId || previous.payloadHash !== hash)
          return NextResponse.json(
            { error: "保存したあとに内容が変わっています。メニューを確認してください。" },
            { status: 409 },
          )
        return NextResponse.json({ success: true, replayed: true, added: 0, skipped: 0 })
      }
      if (!options.ignoreBillingVersion && table.billingVersion !== data.billingVersion)
        return NextResponse.json(
          { error: "税の設定が変わりました。最新の設定で価格を確認してください。" },
          { status: 409 },
        )
      let active = await tx
        .select({ id: menuItems.id, name: menuItems.name, unitPrice: menuItems.unitPrice })
        .from(menuItems)
        .where(and(eq(menuItems.tableId, tableId), isNull(menuItems.deletedAt)))
      let removed = 0
      if (options.mode === "replace" && active.length) {
        // 記録済みの注文は品名と単価を自分で持っているので、メニューを入れ替えても変わらない。
        await tx
          .update(menuItems)
          .set({ deletedAt: new Date(), version: sql`${menuItems.version} + 1` })
          .where(and(eq(menuItems.tableId, tableId), isNull(menuItems.deletedAt)))
        removed = active.length
        active = []
      }
      const seen = new Set(active.map(item => `${item.name}\u0000${item.unitPrice}`))
      const incoming = data.items.filter(item => {
        if (!options.skipDuplicates) return true
        const key = `${item.name}\u0000${item.unitPrice}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      if (active.length + incoming.length > MENU_MAX_ITEMS)
        return NextResponse.json(
          { error: "メニューは1テーブル1,000品まで保存できます。" },
          { status: 400 },
        )
      const [{ last }] = await tx
        .select({ last: sql<number>`coalesce(max(${menuItems.sortOrder}), 0)::int` })
        .from(menuItems)
        .where(eq(menuItems.tableId, tableId))
      const saved = incoming.length
        ? await tx
            .insert(menuItems)
            .values(
              incoming.map((item, index) => ({
                tableId,
                name: item.name,
                unitPrice: item.unitPrice,
                category: clean(item.category),
                sortOrder: last + index + 1,
              })),
            )
            .returning({ id: menuItems.id })
        : []
      await tx.insert(menuRequests).values({
        tableId,
        requestId: data.requestId,
        userId,
        payloadHash: hash,
        itemIds: saved.map(item => item.id),
      })
      return NextResponse.json({
        success: true,
        added: saved.length,
        skipped: data.items.length - incoming.length,
        removed,
      })
    },
    userId,
  )
}

export async function editMenuItem(userId: string, tableId: string, raw: unknown) {
  const parsed = menuEditSchema.safeParse(raw)
  if (!parsed.success)
    return NextResponse.json({ error: "商品と金額を確認してください。" }, { status: 400 })
  const data = parsed.data
  return tableWrite(
    tableId,
    "menu:updated",
    async tx => {
      const table = await menuAccess(tableId, userId, tx)
      if (!table) return forbidden()
      const [item] = await tx
        .select()
        .from(menuItems)
        .where(
          and(
            eq(menuItems.id, data.id),
            eq(menuItems.tableId, tableId),
            isNull(menuItems.deletedAt),
          ),
        )
      if (!item || item.version !== data.version)
        return NextResponse.json(
          {
            error:
              "別の参加者がこの商品を変更しました。最新のメニューを確認してください。入力は保持しています。",
          },
          { status: 409 },
        )
      if (data.billingVersion !== table.billingVersion)
        return NextResponse.json(
          { error: "税の設定が変わりました。最新の設定を確認してください。" },
          { status: 409 },
        )
      await tx
        .update(menuItems)
        .set({
          name: data.name,
          unitPrice: data.unitPrice,
          ...(data.category !== undefined ? { category: clean(data.category) } : {}),
          version: item.version + 1,
        })
        .where(eq(menuItems.id, item.id))
      return NextResponse.json({ success: true })
    },
    userId,
  )
}

export async function deleteMenuItem(userId: string, tableId: string, raw: unknown) {
  const parsed = menuDeleteSchema.safeParse(raw)
  if (!parsed.success)
    return NextResponse.json({ error: "商品と金額を確認してください。" }, { status: 400 })
  const data = parsed.data
  return tableWrite(
    tableId,
    "menu:updated",
    async tx => {
      const table = await menuAccess(tableId, userId, tx)
      if (!table) return forbidden()
      const [item] = await tx
        .select()
        .from(menuItems)
        .where(
          and(
            eq(menuItems.id, data.id),
            eq(menuItems.tableId, tableId),
            isNull(menuItems.deletedAt),
          ),
        )
      if (!item || item.version !== data.version)
        return NextResponse.json(
          {
            error:
              "別の参加者がこの商品を変更しました。最新のメニューを確認してください。入力は保持しています。",
          },
          { status: 409 },
        )
      await tx
        .update(menuItems)
        .set({ deletedAt: new Date(), version: item.version + 1 })
        .where(eq(menuItems.id, item.id))
      return NextResponse.json({ success: true })
    },
    userId,
  )
}
