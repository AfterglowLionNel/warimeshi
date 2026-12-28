import { useEffect, useMemo, useState } from "react"
import type { MenuItem } from "@/lib/menu/types"
import type { TableMember } from "@/lib/types/group"
import { forgetSent } from "@/lib/utils/send-once"
import {
  changeQuantity,
  dropMissingLines,
  findLine,
  hasRoomFor,
  peopleKey,
  readCart,
  saveCart,
  type CartLine,
  type SentOrder,
} from "./cart"

export type MenuCart = ReturnType<typeof useMenuCart>
type ItemLine = CartLine & { item: MenuItem }
type CartGroup = { key: string; people: TableMember[]; lines: ItemLine[] }

/** 登録する前の注文と、次に選ぶ商品をだれの注文にするか。商品を選んであれば、同じタブで開き直しても残る。 */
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
  const [sent, setSent] = useState<SentOrder>()
  const [restored, setRestored] = useState(false)
  useEffect(() => {
    const saved = readCart(storageKey)
    if (saved) {
      setCart(saved.cart)
      setShare(saved.share)
      setSent(saved.sent)
      if (saved.who.length) setWho(saved.who)
    }
    setRestored(true)
  }, [storageKey])
  useEffect(() => {
    if (restored) saveCart(storageKey, { cart, who, share, sent })
  }, [restored, storageKey, cart, who, share, sent])

  const membersById = useMemo(() => new Map(members.map(m => [m.id, m])), [members])
  const itemsById = useMemo(() => new Map(items.map(item => [item.id, item])), [items])
  const lines = useMemo(
    () =>
      dropMissingLines(cart, itemsById, membersById).map((line): ItemLine => ({
        ...line,
        item: itemsById.get(line.itemId)!,
      })),
    [cart, itemsById, membersById],
  )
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
      if (delta > 0 && !hasRoomFor(lines, target)) return false
      setCart(current =>
        changeQuantity(dropMissingLines(current, itemsById, membersById), target, delta),
      )
      return true
    },
    /** 送ったあと、登録されたかどうかがまだ分からない注文。 */
    sent,
    setSent,
    /** order は、登録できた注文か、送り直すのをやめた注文。 */
    clear(order = sent) {
      setCart([])
      setSent(undefined)
      if (order) forgetSent(storageKey, order.body)
    },
  }
}
