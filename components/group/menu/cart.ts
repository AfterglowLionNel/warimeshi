// だれの注文か（1人、またはシェアする複数人）と商品の組で1行。
export type CartLine = { itemId: string; memberIds: string[]; qty: number }
/** サーバーへ送った注文。body は送った内容そのもの、count は品数。 */
export type SentOrder = { body: string; count: number }
type SavedCart = { cart: CartLine[]; who: string[]; share: boolean; sent?: SentOrder }
type LineTarget = { itemId: string; memberIds: readonly string[] }

export const MAX_LINES = 50
export const MAX_QTY = 99

/** 選んだ順番が違っても、同じ人の組なら同じ値になる。 */
export const peopleKey = (memberIds: readonly string[]) => [...memberIds].sort().join(",")

export function findLine<Line extends CartLine>(
  lines: Line[],
  { itemId, memberIds }: LineTarget,
): Line | undefined {
  const key = peopleKey(memberIds)
  return lines.find(line => line.itemId === itemId && peopleKey(line.memberIds) === key)
}

/** 外された参加者や、メニューから消えた商品の行を除く。どちらも、同じ ID では戻らない。 */
export const dropMissingLines = (
  lines: CartLine[],
  itemsById: ReadonlyMap<string, unknown>,
  membersById: ReadonlyMap<string, unknown>,
) =>
  lines.filter(
    ({ itemId, memberIds }) => itemsById.has(itemId) && memberIds.every(id => membersById.has(id)),
  )

/** 行数の上限まで入っていても、同じ商品と人の行があれば数量は増やせる。 */
export const hasRoomFor = (lines: CartLine[], target: LineTarget) =>
  lines.length < MAX_LINES || !!findLine(lines, target)

/** 1行の数量を増減する。0になった行は消し、行数と数量は上限で止める。 */
export function changeQuantity(lines: CartLine[], target: LineTarget, delta: number) {
  const current = findLine(lines, target)
  if (!current) {
    if (delta <= 0 || !hasRoomFor(lines, target)) return lines
    return [...lines, { itemId: target.itemId, memberIds: [...target.memberIds], qty: 1 }]
  }
  const qty = Math.min(MAX_QTY, current.qty + delta)
  return qty <= 0
    ? lines.filter(line => line !== current)
    : lines.map(line => (line === current ? { ...line, qty } : line))
}

/**
 * 失敗の応答から、注文が残っていないと言い切れるか。言い切れれば、内容を変えて送れる。
 * 送り直しへの 401・403・429 などは、前の分を調べる前に返るので、登録済みのこともある。
 */
export const isConclusive = (status: number, resending: boolean) =>
  resending ? status === 400 || status === 409 : status >= 400 && status < 500

const isSentOrder = (value: Partial<SentOrder> | null | undefined): value is SentOrder =>
  typeof value?.body === "string" && Number.isInteger(value.count)

export function readCart(storageKey: string): SavedCart | null {
  try {
    const raw = JSON.parse(
      sessionStorage.getItem(storageKey) || "null",
    ) as Partial<SavedCart> | null
    if (!raw || !Array.isArray(raw.cart)) return null
    const cart = raw.cart
      .filter(
        (l): l is CartLine =>
          !!l &&
          typeof l.itemId === "string" &&
          Array.isArray(l.memberIds) &&
          l.memberIds.every(id => typeof id === "string") &&
          Number.isInteger(l.qty) &&
          l.qty > 0 &&
          l.qty <= MAX_QTY,
      )
      .slice(0, MAX_LINES)
    return {
      cart,
      who: Array.isArray(raw.who)
        ? raw.who.filter((id): id is string => typeof id === "string")
        : [],
      share: raw.share === true,
      sent: isSentOrder(raw.sent) ? raw.sent : undefined,
    }
  } catch {
    return null
  }
}

export function saveCart(storageKey: string, saved: SavedCart) {
  try {
    if (saved.cart.length) sessionStorage.setItem(storageKey, JSON.stringify(saved))
    else sessionStorage.removeItem(storageKey)
  } catch {
    /* 保存できない環境では、画面を開いている間だけ保持する */
  }
}
