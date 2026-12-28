import { useRef, useState } from "react"
import { formatYen } from "@/lib/utils/format"
import { MAX_ORDER_TOTAL } from "@/lib/utils/money"
import { requestBody, sendOnce } from "@/lib/utils/send-once"
import { ORDERS } from "../order-target"
import type { SentOrder } from "./cart"
import type { MenuCart } from "./use-menu-cart"

/** 選んだ商品を注文に登録する。登録されたか分からないときは、送った内容を残し、同じものだけを送り直せるようにする。 */
export function useCartSubmit({
  tableId,
  billingVersion,
  cart,
  reloadMenu,
  onSaved,
}: {
  tableId: string
  billingVersion: number
  cart: MenuCart
  reloadMenu: () => Promise<void>
  onSaved: () => void | Promise<void>
}) {
  const [sending, setSending] = useState<"new" | "again" | null>(null)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const running = useRef(false)

  function createOrder(): SentOrder {
    const orders = cart.lines.map(({ item, memberIds, qty }) => ({
      table_id: tableId,
      menu_item_id: item.id,
      menu_version: item.version,
      billing_version: billingVersion,
      item_name: item.name,
      unit_price: item.unitPrice,
      member_id: memberIds[0],
      ...(memberIds.length > 1 ? { member_ids: memberIds } : {}),
      quantity: qty,
    }))
    return { body: requestBody({ orders }), count: cart.count }
  }

  async function submit() {
    const { sent } = cart
    if (running.current || (!sent && !cart.lines.length)) return
    setError("")
    setMessage("")
    const tooLarge =
      !sent && cart.lines.find(({ item, qty }) => item.unitPrice * qty > MAX_ORDER_TOTAL)
    if (tooLarge) {
      const limit = formatYen(MAX_ORDER_TOTAL)
      setError(`「${tooLarge.item.name}」の合計が${limit}を超えています。数量を減らしてください。`)
      return
    }
    const order = sent ?? createOrder()
    running.current = true
    setSending(sent ? "again" : "new")
    cart.setSent(order)
    try {
      const result = await sendOnce(ORDERS, order.body, !!sent)
      if (result.saved) {
        cart.clear(order)
        setMessage(`${order.count}品を注文に登録しました。`)
        await onSaved()
        return
      }
      if (result.refused) cart.setSent(undefined)
      // 版が合わないときは、最新のメニューを読み直す。
      if (result.status === 409) void reloadMenu()
      setError(result.error)
    } finally {
      running.current = false
      setSending(null)
    }
  }

  return {
    busy: !!sending,
    // 送り直している間も、結果が分からないときの表示を続ける。
    uncertain: !!cart.sent && sending !== "new",
    error,
    setError,
    message,
    setMessage,
    submit,
  }
}
