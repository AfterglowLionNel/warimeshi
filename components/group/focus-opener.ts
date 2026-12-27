import type { RefObject } from "react"

/** ダイアログを閉じるときに、開いたボタンへフォーカスを戻す。ボタンが消えていれば Radix の動作に任せる。 */
export function focusOpener(event: Event, opener: RefObject<HTMLElement | null>) {
  if (!opener.current?.isConnected) return
  event.preventDefault()
  opener.current.focus()
}
