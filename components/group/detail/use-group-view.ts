import { useCallback, useEffect, useState } from "react"
import type { GroupView } from "./view-switch"

/** 注文・メニュー・お会計の切り替え。ブラウザーの「戻る」で戻れるように、URL のハッシュに持つ。 */
export function useGroupView(tableId: string) {
  const storageKey = `wm-view:${tableId}`
  const [view, setView] = useState<GroupView>("orders")
  // サーバーが返した画面に処理が付き、操作を受け付けられるようになったら true になる。
  const [interactive, setInteractive] = useState(false)
  useEffect(() => {
    setInteractive(true)
    // ハッシュが無いときは、この会計で最後に開いていた表示に戻す。
    setView(window.location.hash ? viewFromHash() : readLastView(storageKey))
    const sync = () => setView(viewFromHash())
    window.addEventListener("hashchange", sync)
    return () => window.removeEventListener("hashchange", sync)
  }, [storageKey])

  const goToView = useCallback(
    (next: GroupView) => {
      const { pathname, search } = window.location
      const hash = next === "orders" ? "" : `#${next}`
      window.history.pushState(null, "", pathname + search + hash)
      saveLastView(storageKey, next)
      setView(next)
      window.scrollTo({ top: 0, behavior: "instant" })
    },
    [storageKey],
  )
  return { view, interactive, goToView }
}

function viewFromHash(): GroupView {
  const { hash } = window.location
  if (hash === "#checkout") return "checkout"
  return hash === "#menu" ? "menu" : "orders"
}

function readLastView(storageKey: string): GroupView {
  try {
    const saved = sessionStorage.getItem(storageKey)
    return saved === "menu" || saved === "checkout" ? saved : "orders"
  } catch {
    return "orders"
  }
}

function saveLastView(storageKey: string, view: GroupView) {
  try {
    sessionStorage.setItem(storageKey, view)
  } catch {
    /* 覚えていなくても動く */
  }
}
