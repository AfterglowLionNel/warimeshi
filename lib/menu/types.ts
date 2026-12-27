import { z } from "zod"

export const MENU_CATEGORY_MAX = 40

export const menuItemInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    unitPrice: z.number().int().min(0).max(10_000_000),
    // メニューに書かれた区分（「一品料理」など）。空なら区分なし。
    category: z.string().trim().max(MENU_CATEGORY_MAX).nullable().optional(),
  })
  .strict()

export type MenuItem = {
  id: string
  version: number
  name: string
  unitPrice: number
  category: string | null
}

/** 区分ごとにまとめる。区分は最初に出てきた順、区分なしは最後に「その他」として返す。 */
export function groupMenuByCategory<T extends { category: string | null }>(
  items: readonly T[],
): { category: string | null; items: T[] }[] {
  const groups = new Map<string, T[]>()
  const rest: T[] = []
  for (const item of items) {
    const key = item.category?.trim()
    if (!key) {
      rest.push(item)
      continue
    }
    const list = groups.get(key)
    if (list) list.push(item)
    else groups.set(key, [item])
  }
  const result: { category: string | null; items: T[] }[] = [...groups].map(([category, list]) => ({
    category,
    items: list,
  }))
  if (rest.length) result.push({ category: null, items: rest })
  return result
}
