import "server-only"
import sharp, { type OutputInfo } from "sharp"
import { and, asc, count, eq, gt, lte, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { lineImages } from "@/lib/db/schema"

// LINE で預かった画像。読むのは本人の AI アプリだけ（MCP の get_line_image）。登録後か24時間で消す。

export const IMAGE_TTL_MS = 24 * 60 * 60 * 1000
export const IMAGE_MAX_PER_USER = 20
const MAX_INPUT_BYTES = 20 * 1024 * 1024
const LONG_EDGE = 1568

export async function purgeExpiredImages() {
  await db.delete(lineImages).where(lte(lineImages.expiresAt, new Date()))
}

export type SaveImageResult =
  | { ok: true; id: string; count: number }
  | { ok: false; reason: "limit" | "too_large" | "unreadable" }

/** 画像を縮めて（長辺 1568px の JPEG）保存する。写真の向きは撮ったときの向きに直す。 */
export async function saveLineImage(
  userId: string,
  tableId: string | null,
  input: Buffer,
): Promise<SaveImageResult> {
  if (input.length > MAX_INPUT_BYTES) return { ok: false, reason: "too_large" }
  await purgeExpiredImages()
  const [{ value }] = await db
    .select({ value: count() })
    .from(lineImages)
    .where(and(eq(lineImages.userId, userId), gt(lineImages.expiresAt, new Date())))
  if (value >= IMAGE_MAX_PER_USER) return { ok: false, reason: "limit" }
  let out: { data: Buffer; info: OutputInfo }
  try {
    out = await sharp(input, { failOn: "error", limitInputPixels: 80_000_000 })
      .rotate()
      .resize({ width: LONG_EDGE, height: LONG_EDGE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer({ resolveWithObject: true })
  } catch {
    return { ok: false, reason: "unreadable" }
  }
  // 写真は同時に何枚も届くので、利用者ごとに順番を待たせてから数え直して入れる。
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`line-image:${userId}`}))`)
    const [{ value: now }] = await tx
      .select({ value: count() })
      .from(lineImages)
      .where(and(eq(lineImages.userId, userId), gt(lineImages.expiresAt, new Date())))
    if (now >= IMAGE_MAX_PER_USER) return { ok: false, reason: "limit" } as const
    const [row] = await tx
      .insert(lineImages)
      .values({
        userId,
        tableId,
        mimeType: "image/jpeg",
        data: out.data.toString("base64"),
        width: out.info.width,
        height: out.info.height,
        expiresAt: new Date(Date.now() + IMAGE_TTL_MS),
      })
      .returning({ id: lineImages.id })
    return { ok: true, id: row.id, count: now + 1 } as const
  })
}

export async function listLineImages(userId: string) {
  await purgeExpiredImages()
  return db
    .select({
      id: lineImages.id,
      tableId: lineImages.tableId,
      width: lineImages.width,
      height: lineImages.height,
      createdAt: lineImages.createdAt,
      expiresAt: lineImages.expiresAt,
    })
    .from(lineImages)
    .where(and(eq(lineImages.userId, userId), gt(lineImages.expiresAt, new Date())))
    .orderBy(asc(lineImages.createdAt))
}

export async function getLineImage(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(lineImages)
    .where(
      and(
        eq(lineImages.id, id),
        eq(lineImages.userId, userId),
        gt(lineImages.expiresAt, new Date()),
      ),
    )
    .limit(1)
  return row ?? null
}

export async function deleteLineImage(userId: string, id: string) {
  const deleted = await db
    .delete(lineImages)
    .where(and(eq(lineImages.id, id), eq(lineImages.userId, userId)))
    .returning({ id: lineImages.id })
  return deleted.length > 0
}
