import { NextResponse } from "next/server"
import { and, eq, gte, sql } from "drizzle-orm"
import { z } from "zod"
import { createHash } from "node:crypto"
import { db } from "@/lib/db"
import { menuReadings, tables } from "@/lib/db/schema"
import { requestUserId } from "@/lib/auth/request-user"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit"
import { menuAccess } from "@/lib/menu/access"
import { extractMenu, menuProviderInfo } from "@/lib/menu/provider"
import { billingSettings } from "@/lib/utils/billing"
import { readUploadJson, validateMenuImages } from "@/lib/menu/images"

export const runtime = "nodejs"
export const maxDuration = 200
const inputSchema = z.object({ requestId: z.string().uuid(), billingVersion: z.number().int().min(0), images: z.array(z.object({ mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]), dataBase64: z.string().min(4).max(5_600_000) }).strict()).min(1).max(3) }).strict()

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const fail = requireSameOrigin(request)
  if (fail) return fail
  const userId = await requestUserId(request)
  if (!userId) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "テーブルが不正です" }, { status: 400 })
  const table = await menuAccess(id, userId)
  if (!table) return NextResponse.json({ error: "このテーブルのメニューは操作できません。" }, { status: 403 })
  if (!menuProviderInfo().configured) return NextResponse.json({ error: "画像読み取りの接続が未設定です。商品を手入力して追加できます。" }, { status: 503 })
  const limit = await rateLimit(clientKey(request, "menu-read"), { windowSec: 60, max: 10 })
  if (!limit.allowed) return NextResponse.json({ error: "少し待ってから再試行してください。" }, { status: 429, headers: rateLimitHeaders(limit) })
  const raw = await readUploadJson(request).catch(() => null)
  const parsed = inputSchema.safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: "JPEG・PNG・WebP画像を3枚まで選んでください。" }, { status: 400 })
  const data = parsed.data
  const hash = createHash("sha256").update(JSON.stringify(data)).digest("hex")
  const admitted = await db.transaction(async tx => {
    await tx.select({ id: tables.id }).from(tables).where(eq(tables.id, id)).for("update")
    // The per-user advisory lock makes the quota work across tables and processes.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"menu-reading:" + userId}))`)
    const activeTable = await menuAccess(id, userId, tx)
    if (!activeTable) return NextResponse.json({ error: "このテーブルには参加していません。" }, { status: 403 })
    if (data.billingVersion !== activeTable.billingVersion) return NextResponse.json({ error: "税の設定が変わりました。画面を更新してから読み取ってください。" }, { status: 409 })
    const [previous] = await tx.select().from(menuReadings).where(eq(menuReadings.id, data.requestId))
    if (previous) {
      if (previous.userId !== userId || previous.tableId !== id || previous.payloadHash !== hash) return NextResponse.json({ error: "同じ読み取りの内容が変わっています。" }, { status: 409 })
      if (previous.status === "completed") return NextResponse.json({ ...previous.result, billingVersion: data.billingVersion })
      if (previous.status === "processing" && previous.createdAt.getTime() > Date.now() - 210_000) return NextResponse.json({ error: "読み取り中です。少し待って、同じ画像で結果を確認してください。", pending: true }, { status: 409 })
      return NextResponse.json({ error: "前回の読み取りは完了しませんでした。もう一度読み取ってください。", retryable: true }, { status: 502 })
    }
    const recentUser = await tx.select({ status: menuReadings.status, createdAt: menuReadings.createdAt }).from(menuReadings).where(and(eq(menuReadings.userId, userId), gte(menuReadings.createdAt, new Date(Date.now() - 86_400_000))))
    const recentTable = await tx.select({ status: menuReadings.status, createdAt: menuReadings.createdAt }).from(menuReadings).where(and(eq(menuReadings.tableId, id), gte(menuReadings.createdAt, new Date(Date.now() - 86_400_000))))
    if (recentUser.length >= 30 || recentTable.length >= 60 || [...recentUser, ...recentTable].some(row => row.status === "processing" && row.createdAt.getTime() > Date.now() - 210_000)) return NextResponse.json({ error: "読み取りの回数または同時実行の上限に達しました。時間をおいて再試行してください。" }, { status: 429 })
    await tx.insert(menuReadings).values({ id: data.requestId, tableId: id, userId, payloadHash: hash, status: "processing" })
    return null
  })
  if (admitted) return admitted
  try {
    const images = await validateMenuImages(data.images)
    const result = await extractMenu(images, billingSettings(table.billingSettings), AbortSignal.timeout(180_000))
    await db.update(menuReadings).set({ status: "completed", result }).where(eq(menuReadings.id, data.requestId))
    if (!await menuAccess(id, userId)) return NextResponse.json({ error: "テーブルへの参加状態を確認してください。" }, { status: 403 })
    return NextResponse.json({ ...result, billingVersion: data.billingVersion })
  } catch (error) {
    await db.update(menuReadings).set({ status: "failed" }).where(eq(menuReadings.id, data.requestId))
    const message = error instanceof Error && error.name === "Error" && !error.message.includes("\n") ? error.message : "画像を読み取れませんでした。画像を確認して再試行してください。"
    return NextResponse.json({ error: message, retryable: true }, { status: 502 })
  }
}
