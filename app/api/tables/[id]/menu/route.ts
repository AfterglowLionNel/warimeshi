import { NextResponse } from "next/server"
import { and, eq, isNull, inArray } from "drizzle-orm"
import { z } from "zod"
import { createHash } from "node:crypto"
import { db } from "@/lib/db"
import { menuItems, menuRequests } from "@/lib/db/schema"
import { requestUserId } from "@/lib/auth/request-user"
import { readJson } from "@/lib/security/read-json"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { tableWrite } from "@/lib/db/table-write"
import { menuAccess } from "@/lib/menu/access"
import { menuItemInputSchema } from "@/lib/menu/types"
import { menuProviderInfo } from "@/lib/menu/provider"

type Context = { params: Promise<{ id: string }> }
const versionSchema = z.number().int().min(0)
const createSchema = z.object({ requestId: z.string().uuid(), billingVersion: versionSchema, items: z.array(menuItemInputSchema).min(1).max(300) }).strict()
const editSchema = menuItemInputSchema.extend({ id: z.string().uuid(), version: versionSchema, billingVersion: versionSchema }).strict()
const deleteSchema = z.object({ id: z.string().uuid(), version: versionSchema }).strict()
const forbidden = () => NextResponse.json({ error: "このテーブルのメニューは操作できません。" }, { status: 403 })

export async function GET(request: Request, { params }: Context) {
  const userId = await requestUserId(request)
  if (!userId) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "テーブルが不正です" }, { status: 400 })
  const table = await menuAccess(id, userId)
  if (!table) return forbidden()
  const items = await db.select({ id: menuItems.id, name: menuItems.name, unitPrice: menuItems.unitPrice, version: menuItems.version }).from(menuItems)
    .where(and(eq(menuItems.tableId, id), isNull(menuItems.deletedAt))).orderBy(menuItems.createdAt, menuItems.id)
  return NextResponse.json({ items, billingVersion: table.billingVersion, provider: menuProviderInfo() }, { headers: { "Cache-Control": "no-store" } })
}

async function mutate(request: Request, { params }: Context, operation: "create" | "edit" | "delete") {
  const fail = requireSameOrigin(request)
  if (fail) return fail
  const userId = await requestUserId(request)
  if (!userId) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "テーブルが不正です" }, { status: 400 })
  const raw: unknown = await readJson(request)
  return tableWrite(id, "menu:updated", async tx => {
    const table = await menuAccess(id, userId, tx)
    if (!table) return forbidden()
    if (operation === "create") {
      const parsed = createSchema.safeParse(raw)
      if (!parsed.success) return NextResponse.json({ error: "商品名と整数円の単価を確認してください。" }, { status: 400 })
      const data = parsed.data
      const hash = createHash("sha256").update(JSON.stringify(data)).digest("hex")
      const [previous] = await tx.select().from(menuRequests).where(and(eq(menuRequests.tableId, id), eq(menuRequests.requestId, data.requestId)))
      if (previous) {
        if (previous.userId !== userId || previous.payloadHash !== hash) return NextResponse.json({ error: "同じ保存操作の内容が変わっています。メニューを確認してください。" }, { status: 409 })
        return NextResponse.json({ success: true, replayed: true })
      }
      if (table.billingVersion !== data.billingVersion) return NextResponse.json({ error: "税の設定が変わりました。最新の設定で価格を確認してください。" }, { status: 409 })
      const active = await tx.select({ id: menuItems.id }).from(menuItems).where(and(eq(menuItems.tableId, id), isNull(menuItems.deletedAt)))
      if (active.length + data.items.length > 1000) return NextResponse.json({ error: "メニューは1テーブル1,000品まで保存できます。" }, { status: 400 })
      const saved = await tx.insert(menuItems).values(data.items.map(item => ({ ...item, tableId: id }))).returning({ id: menuItems.id })
      await tx.insert(menuRequests).values({ tableId: id, requestId: data.requestId, userId, payloadHash: hash, itemIds: saved.map(item => item.id) })
      return NextResponse.json({ success: true })
    }
    const parsed = operation === "edit" ? editSchema.safeParse(raw) : deleteSchema.safeParse(raw)
    if (!parsed.success) return NextResponse.json({ error: "商品と金額を確認してください。" }, { status: 400 })
    const data = parsed.data
    const [item] = await tx.select().from(menuItems).where(and(eq(menuItems.id, data.id), eq(menuItems.tableId, id), isNull(menuItems.deletedAt)))
    if (!item || item.version !== data.version) return NextResponse.json({ error: "別の参加者がこの商品を変更しました。最新のメニューを確認してください。入力は保持しています。" }, { status: 409 })
    if ("billingVersion" in data && data.billingVersion !== table.billingVersion) return NextResponse.json({ error: "税の設定が変わりました。最新の設定を確認してください。" }, { status: 409 })
    await tx.update(menuItems).set(operation === "delete" ? { deletedAt: new Date(), version: item.version + 1 } : { name: (data as z.infer<typeof editSchema>).name, unitPrice: (data as z.infer<typeof editSchema>).unitPrice, version: item.version + 1 }).where(inArray(menuItems.id, [item.id]))
    return NextResponse.json({ success: true })
  }, userId)
}

export const POST = (request: Request, context: Context) => mutate(request, context, "create")
export const PATCH = (request: Request, context: Context) => mutate(request, context, "edit")
export const DELETE = (request: Request, context: Context) => mutate(request, context, "delete")
