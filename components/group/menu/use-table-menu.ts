import { useCallback, useEffect, useState } from "react"
import { menuHeaders } from "@/lib/menu/client"
import type { MenuItem } from "@/lib/menu/types"

/** テーブルに保存したメニュー。refreshTrigger が変わるたびに読み直す。 */
export function useTableMenu(tableId: string, refreshTrigger: number) {
  const [items, setItems] = useState<MenuItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const reload = useCallback(async () => {
    try {
      const response = await fetch(`/api/tables/${tableId}/menu`, {
        headers: menuHeaders(),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "メニューを取得できません。")
      setItems(result.items)
      setLoadError("")
    } catch (e) {
      setLoadError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "メニューを取得できません。再試行してください。",
      )
    } finally {
      setLoading(false)
    }
  }, [tableId])
  useEffect(() => {
    void reload()
  }, [reload, refreshTrigger])
  return { items, loading, loadError, reload }
}
