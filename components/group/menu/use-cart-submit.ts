import { useRef, useState } from "react"
import { finishOperation, menuHeaders, operationId } from "@/lib/menu/client"
import { formatYen } from "@/lib/utils/format"
import { MAX_ORDER_TOTAL } from "@/lib/utils/money"
import type { MenuCart } from "./use-menu-cart"

/** 選んだ商品を注文に登録する。結果が分からないまま送り直しても、同じ内容なら二重に登録しない。 */
export function useCartSubmit({
  tableId,
  userId,
  billingVersion,
  cart,
  reloadMenu,
  onSaved,
}: {
  tableId: string
  userId: string
  billingVersion: number
  cart: MenuCart
  reloadMenu: () => Promise<void>
  onSaved: () => void | Promise<void>
}) {
  const operationKey = `wm-menu-order:${tableId}:${userId}`
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const running = useRef(false)

  async function submit() {
    if (running.current || !cart.lines.length) return
    setError("")
    setMessage("")
    const tooLarge = cart.lines.find(({ item, qty }) => item.unitPrice * qty > MAX_ORDER_TOTAL)
    if (tooLarge) {
      const limit = formatYen(MAX_ORDER_TOTAL)
      setError(`「${tooLarge.item.name}」の合計が${limit}を超えています。数量を減らしてください。`)
      return
    }
    try {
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
      running.current = true
      setBusy(true)
      const requestId = await operationId(operationKey, orders)
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: menuHeaders(),
        body: JSON.stringify({ requestId, orders }),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        // 版が合わないときは、最新のメニューを読み直す。次は新しい内容として送る。
        if (response.status >= 400 && response.status < 500) finishOperation(operationKey)
        if (response.status === 409) void reloadMenu()
        throw new Error(result.error || "注文を保存できませんでした。")
      }
      finishOperation(operationKey)
      cart.clear()
      setMessage(`${cart.count}品を注文に登録しました。`)
      await onSaved()
    } catch (e) {
      setError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "保存結果を確認できません。入力は残しています。同じ内容でもう一度登録できます。",
      )
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return { busy, error, setError, message, setMessage, submit }
}
