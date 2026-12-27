import { useCallback, useEffect, useRef, useState } from "react"
import { menuHeaders } from "@/lib/menu/client"
import type { MenuItem } from "@/lib/menu/types"

/** テーブルに保存したメニュー。refreshTrigger が変わるたびに読み直す。 */
export function useTableMenu(tableId: string, refreshTrigger: number) {
  const [items, setItems] = useState<MenuItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  // 読み直しは重なることがある。始めた順に番号を付け、いま出ている内容より古い結果は捨てる。
  // メニューの編集画面が読み直しの終わりを待つので、前の読み込みを中断はしない。
  const lastStarted = useRef(0)
  const lastShown = useRef(0)
  const reload = useCallback(async () => {
    const turn = ++lastStarted.current
    const result = await fetchMenu(tableId)
    if (turn < lastShown.current) return
    if ("error" in result) setLoadError(result.error)
    else {
      lastShown.current = turn
      setItems(result.items)
      setLoadError("")
    }
    setLoading(false)
  }, [tableId])
  useEffect(() => {
    void reload()
  }, [reload, refreshTrigger])
  return { items, loading, loadError, reload }
}

/** 読み込めなかったときは、画面に出す理由を返す。 */
async function fetchMenu(tableId: string): Promise<{ items: MenuItem[] } | { error: string }> {
  try {
    const response = await fetch(`/api/tables/${tableId}/menu`, {
      headers: menuHeaders(),
      signal: AbortSignal.timeout(15000),
    })
    const result = await response.json()
    if (response.ok) return { items: result.items }
    return { error: result.error || "メニューを取得できません。" }
  } catch {
    return { error: "メニューを取得できません。再試行してください。" }
  }
}
