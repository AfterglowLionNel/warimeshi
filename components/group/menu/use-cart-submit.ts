import { useRef, useState } from "react"
import { menuHeaders } from "@/lib/menu/client"
import { formatYen } from "@/lib/utils/format"
import { MAX_ORDER_TOTAL } from "@/lib/utils/money"
import { isConclusive, type SentOrder } from "./cart"
import type { MenuCart } from "./use-menu-cart"

const UNKNOWN_RESULT = "保存結果を確認できませんでした。同じ内容で再送できます。"

/**
 * 選んだ商品を注文に登録する。
 * 登録されたか分からないときは、送った内容を残し、同じものだけを送り直せるようにする。
 * サーバーは同じ番号の注文を1回だけ登録するが、内容を変えて送ると、前の分も残って二重になるため。
 */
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
    return { body: JSON.stringify({ requestId: crypto.randomUUID(), orders }), count: cart.count }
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
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: menuHeaders(),
        body: order.body,
        signal: AbortSignal.timeout(15000),
      })
      if (response.ok) {
        cart.clear()
        setMessage(`${order.count}品を注文に登録しました。`)
        await onSaved()
        return
      }
      const result = await response.json().catch(() => ({}))
      const known = isConclusive(response.status, !!sent)
      if (known) cart.setSent(undefined)
      // 版が合わないときは、最新のメニューを読み直す。
      if (response.status === 409) void reloadMenu()
      setError(result.error || (known ? "注文を保存できませんでした。" : UNKNOWN_RESULT))
    } catch {
      setError(UNKNOWN_RESULT)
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
