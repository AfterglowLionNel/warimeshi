import { useRef, useState } from "react"
import {
  forgetSent,
  requestBody,
  sendOnce,
  type SendResult,
  type SendTarget,
} from "@/lib/utils/send-once"

/**
 * 1回だけ登録したい内容を送る。登録されたか分からないときは、送った内容を控えておき、次も同じものを送る。
 * uncertain の間は、入力を変えられないようにする。変えても、送られるのは前の内容のため。
 * storageKey は、呼び出し側が控えを残す場所。unfinished は、前に開いたときの控え。
 */
export function useSendOnce(target: SendTarget, storageKey: string, unfinished?: string) {
  const [sent, setSent] = useState(unfinished)
  const [sending, setSending] = useState<"new" | "again" | null>(null)
  const running = useRef(false)

  /** content は、送り直すときには使わない。前の送信がまだ終わっていなければ、何もせず null を返す。 */
  async function send<T = unknown>(content: () => object): Promise<SendResult<T> | null> {
    if (running.current) return null
    const body = sent ?? requestBody(content())
    running.current = true
    setSending(sent ? "again" : "new")
    setSent(body)
    const result = await sendOnce<T>(target, body, !!sent)
    if (result.saved || result.refused) setSent(undefined)
    if (result.saved) forgetSent(storageKey, body)
    setSending(null)
    running.current = false
    return result
  }

  return {
    send,
    sent,
    setSent,
    busy: !!sending,
    // 送り直している間も、結果が分からないときの表示を続ける。
    uncertain: !!sent && sending !== "new",
  }
}
