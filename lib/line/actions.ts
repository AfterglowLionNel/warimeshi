import { z } from "zod"

// ボタンを押したときに LINE から届く postback の中身。300文字までなので、短い URL の query にする。
// 中身は利用者が書き換えられる前提で扱い、権限は処理の側で必ず確かめる。

const uuid = z.string().uuid()
export const lineActionSchema = z.discriminatedUnion("a", [
  z.object({ a: z.literal("home") }),
  z.object({ a: z.literal("start") }),
  z.object({ a: z.literal("link") }),
  z.object({ a: z.literal("confirm"), c: z.string().max(120) }),
  z.object({ a: z.literal("switch") }),
  z.object({ a: z.literal("invite") }),
  z.object({ a: z.literal("more") }),
  z.object({ a: z.literal("photo") }),
  z.object({ a: z.literal("orders"), t: uuid.optional() }),
  z.object({ a: z.literal("settle"), t: uuid.optional() }),
  z.object({ a: z.literal("select"), t: uuid }),
  z.object({ a: z.literal("paid"), t: uuid, p: uuid, v: z.enum(["0", "1"]) }),
  z.object({ a: z.literal("delete"), t: uuid }),
  z.object({ a: z.literal("deleteok"), t: uuid }),
  // グループ
  z.object({ a: z.literal("gbind"), t: uuid }),
  z.object({ a: z.literal("gjoin") }),
  z.object({ a: z.literal("gupload") }),
  z.object({ a: z.literal("gunbind") }),
])
export type LineAction = z.infer<typeof lineActionSchema>

export function encodeAction(action: LineAction) {
  return new URLSearchParams(Object.entries(action) as [string, string][]).toString()
}

export function decodeAction(data: string): LineAction | null {
  if (data.length > 300) return null
  const parsed = lineActionSchema.safeParse(Object.fromEntries(new URLSearchParams(data)))
  return parsed.success ? parsed.data : null
}

/** 下部メニュー（リッチメニュー）のボタン。注文するは LINE の中の画面を開く。 */
export const RICH_MENU_ACTIONS = ["order", "photo", "orders", "settle", "invite", "switch", "more"] as const
