import { useEffect, useMemo, useState } from "react"
import type { MenuItem } from "@/lib/menu/types"
import type { TableMember } from "@/lib/types/group"
import {
  changeQuantity,
  findLine,
  MAX_LINES,
  peopleKey,
  readCart,
  saveCart,
  type CartLine,
} from "./cart"

export type MenuCart = ReturnType<typeof useMenuCart>
type ItemLine = CartLine & { item: MenuItem }
type CartGroup = { key: string; people: TableMember[]; lines: ItemLine[] }

/** 登録する前の注文と、次に選ぶ商品をだれの注文にするか。ページを開き直しても残る。 */
export function useMenuCart({
  storageKey,
  items,
  members,
  currentMemberId,
}: {
  storageKey: string
  items: MenuItem[]
  members: TableMember[]
  currentMemberId: string
}) {
  const [who, setWho] = useState<string[]>([currentMemberId])
  const [share, setShare] = useState(false)
  const [cart, setCart] = useState<CartLine[]>([])
  const [restored, setRestored] = useState(false)
  useEffect(() => {
    const saved = readCart(storageKey)
    if (saved) {
      setCart(saved.cart)
      setShare(saved.share)
      if (saved.who.length) setWho(saved.who)
    }
    setRestored(true)
  }, [storageKey])
  useEffect(() => {
    if (restored) saveCart(storageKey, { cart, who, share })
  }, [restored, storageKey, cart, who, share])

  const membersById = useMemo(() => new Map(members.map(m => [m.id, m])), [members])
  // 外された参加者と、メニューから消えた商品の行は数えない。
  const lines = useMemo(() => {
    const itemsById = new Map(items.map(item => [item.id, item]))
    return cart.flatMap((line): ItemLine[] => {
      const item = itemsById.get(line.itemId)
      return item && line.memberIds.every(id => membersById.has(id)) ? [{ ...line, item }] : []
    })
  }, [cart, items, membersById])
  // 確認の画面では、だれの注文かごとにまとめる。
  const groups = useMemo(() => {
    const byPeople = new Map<string, CartGroup>()
    for (const line of lines) {
      const key = peopleKey(line.memberIds)
      const group = byPeople.get(key)
      if (group) group.lines.push(line)
      else
        byPeople.set(key, {
          key,
          people: line.memberIds.map(id => membersById.get(id)!),
          lines: [line],
        })
    }
    return [...byPeople.values()]
  }, [lines, membersById])

  const chosen = useMemo(() => {
    const valid = who.filter(id => membersById.has(id))
    if (share) return valid
    if (valid.length) return [valid[0]]
    return membersById.has(currentMemberId) ? [currentMemberId] : []
  }, [who, share, membersById, currentMemberId])

  return {
    lines,
    groups,
    count: lines.reduce((sum, line) => sum + line.qty, 0),
    subtotal: lines.reduce((sum, line) => sum + line.item.unitPrice * line.qty, 0),
    chosen,
    share,
    canAdd: share ? chosen.length >= 2 : chosen.length === 1,
    pickMember(id: string) {
      if (!share) setWho([id])
      else setWho(chosen.includes(id) ? chosen.filter(value => value !== id) : [...chosen, id])
    },
    changeShare(value: boolean) {
      setShare(value)
      if (!value) setWho([chosen[0] || currentMemberId])
    },
    /** 選んだ人の注文に入っている数量。 */
    quantityOf: (itemId: string) => findLine(lines, { itemId, memberIds: chosen })?.qty ?? 0,
    /** 数量を増減する。行数の上限で足せないときは false を返す。 */
    change(itemId: string, memberIds: readonly string[], delta: number) {
      const target = { itemId, memberIds }
      if (delta > 0 && cart.length >= MAX_LINES && !findLine(cart, target)) return false
      setCart(current => changeQuantity(current, target, delta))
      return true
    },
    clear: () => setCart([]),
  }
}
