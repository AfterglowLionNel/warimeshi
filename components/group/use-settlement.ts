import { useEffect, useEffectEvent, useState } from "react"
import { getGuestToken } from "@/lib/guest/guest-session"
import type { Bill } from "@/lib/utils/billing"
import type { PaymentLine } from "@/lib/utils/my-payment"
import type { SettleBody, SettlementPayer } from "@/lib/services/settlement"
import { isSameSplit } from "./checkout/draft-rules"

export type SavedPayment = PaymentLine & { id: string; paidAt: string | null }
export type Settlement = {
  data: SavedPayment[]
  revision: string
  needsRecalculation: boolean
  bill: Bill
  totalAmount: number
  memberAmounts: Record<string, number>
  payerId: string | null
  payerName: string | null
  payers: (SettlementPayer & { name: string })[]
  splitMode: SettleBody["splitMode"]
  settings: Partial<SettleBody>
}
export type Preview = {
  snapshot: string
  memberAmounts: Record<string, number>
  totalAmount: number
  bill: Bill
  payers: SettlementPayer[]
  members: { id: string; displayName: string }[]
  transfers: { from: string; to: string; amount: number }[]
  paidConflicts: {
    fromMemberId: string
    toMemberId: string
    paidAmount: number
    nextAmount: number
  }[]
}

function headers(): Record<string, string> {
  const guest = getGuestToken()
  return guest ? { "X-Guest-Token": guest } : {}
}

/** Both columns use one GET. Keep a local draft intact when another client updates the table. */
export function useSettlement(
  tableId: string,
  active: boolean,
  refresh: number,
  /** 入力していて、まだ確定していない割り方。なければ null */
  unsaved: Partial<SettleBody> | null,
  apply: (value: Settlement) => void,
) {
  const [saved, setSaved] = useState<Settlement | null>(null)
  const [failed, setFailed] = useState(false)
  const [changed, setChanged] = useState(false)
  const [loading, setLoading] = useState(true)
  const receive = useEffectEvent((next: Settlement) => {
    if (saved?.revision !== next.revision) {
      // 自分が確定した会計は、確定の応答より先に届くことも、応答が失われて初めて届くこともある。
      if (unsaved && !isSameSplit(next.settings, unsaved)) setChanged(true)
      else {
        apply(next)
        setChanged(false)
      }
    }
    setSaved(next)
    setFailed(false)
    setLoading(false)
  })

  useEffect(() => {
    if (!active) return
    const abort = new AbortController()
    async function fetchSaved() {
      try {
        const response = await fetch(`/api/payments?tableId=${tableId}`, {
          headers: headers(),
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
        })
        if (!response.ok) throw new Error("settlement")
        const next: Settlement = await response.json()
        if (!abort.signal.aborted) receive(next)
      } catch {
        if (!abort.signal.aborted) {
          setFailed(true)
          setLoading(false)
        }
      }
    }
    void fetchSaved()
    return () => abort.abort()
  }, [active, refresh, tableId])

  function reset() {
    if (!saved) return
    apply(saved)
    setChanged(false)
  }
  return { saved, changed, failed, loading, reset, reload: () => setLoading(true) }
}

/** Each preview belongs to one exact set of inputs and table updates. Never enable save with an old result. */
export function useSettlementPreview(
  body: string | null,
  revision: string | undefined,
  refresh: number,
) {
  const key = body && revision ? `${refresh}:${revision}:${body}` : null
  const [result, setResult] = useState<{ key: string; value?: Preview; error?: string } | null>(
    null,
  )
  useEffect(() => {
    if (!key || !body || !revision) return
    const abort = new AbortController()
    const timer = window.setTimeout(async () => {
      const failed = "金額を確認できませんでした。通信状況を確認して再試行してください。"
      try {
        const response = await fetch("/api/payments/preview", {
          method: "POST",
          body,
          headers: {
            ...headers(),
            "Content-Type": "application/json",
            "X-Settlement-Revision": revision,
          },
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
        })
        const value = await response.json()
        if (abort.signal.aborted) return
        if (!response.ok || !value.preview) setResult({ key, error: value.error || failed })
        else setResult({ key, value })
      } catch {
        if (!abort.signal.aborted) setResult({ key, error: failed })
      }
    }, 180)
    return () => {
      window.clearTimeout(timer)
      abort.abort()
    }
  }, [key, body, revision])
  const current = result?.key === key ? result : null
  return { preview: current?.value, error: current?.error, pending: !!key && !current }
}
