import { useEffect, useRef } from "react"

/**
 * 会計を確定したあとに、支払いの欄まで画面を動かす。
 * 確定すると欄の並びが変わるので、読み直した会計が新しい並びで出るまで待つ。
 */
export function useScrollToPayments(active: boolean, loading: boolean) {
  const requested = useRef(false)
  useEffect(() => {
    // 待っている間にほかの画面へ移ったら、戻ってきても動かさない。
    requested.current = false
  }, [active])
  useEffect(() => {
    if (loading || !requested.current) return
    requested.current = false
    document.getElementById("payments-panel")?.scrollIntoView({ block: "start" })
  }, [loading])
  return () => {
    requested.current = true
  }
}
