"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { getGuestToken } from "@/lib/guest/guest-session"
import { restoreTaxi, taxiPayload, type TaxiDraft } from "./taxi-draft"

function headers() {
  const token = getGuestToken()
  return { "Content-Type": "application/json", ...(token ? { "X-Guest-Token": token } : {}) }
}

export function useTaxiRecord(tableId: string | undefined, setDraft: (draft: TaxiDraft) => void) {
  const [reading, setReading] = useState(!!tableId)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")
  const [revision, setRevision] = useState<string | null | undefined>(undefined)
  const [saved, setSaved] = useState<string | null>(null)
  const [latestTotal, setLatestTotal] = useState<number | null>(null)
  const [conflict, setConflict] = useState(false)
  const generation = useRef(0)
  const posting = useRef(false)

  const read = useCallback(
    async (replace: boolean, changed = false) => {
      if (!tableId) return
      const request = ++generation.current
      setReading(true)
      try {
        const response = await fetch(`/api/taxi-records?tableId=${tableId}`, {
          headers: headers(),
          signal: AbortSignal.timeout(15000),
          cache: "no-store",
        })
        if (!response.ok) throw new Error("read")
        const { data } = await response.json()
        if (request !== generation.current) return
        const restored = data && restoreTaxi(data)
        if (data && (!restored || !data.id)) throw new Error("invalid record")
        const calculation = restored ? taxiPayload(restored) : null
        if (restored && !calculation) throw new Error("invalid fare")
        setRevision(data?.id ?? null)
        setSaved(calculation ? JSON.stringify(calculation.payload) : null)
        setLatestTotal(calculation?.result.totalFare ?? null)
        setConflict(changed && !!restored && !replace)
        if (restored && replace) setDraft(restored)
        setMessage(
          changed && !replace
            ? "ほかの参加者が更新しました。入力は残っています。"
            : replace
              ? restored
                ? "保存済みの計算を読み込みました。"
                : "保存済みの計算はありません。"
              : "",
        )
      } catch {
        if (request === generation.current) {
          setRevision(undefined)
          setMessage("保存状態を確認できませんでした。通信を確認してもう一度お試しください。")
        }
      } finally {
        if (request === generation.current) setReading(false)
      }
    },
    [tableId, setDraft],
  )

  const invalidate = useCallback(() => {
    generation.current++
  }, [])
  useEffect(() => {
    void read(false)
    return invalidate
  }, [read, invalidate])

  async function save(calculation: ReturnType<typeof taxiPayload>) {
    if (!tableId || !calculation || reading || posting.current || revision === undefined) return
    posting.current = true
    setSaving(true)
    const sent = JSON.stringify(calculation.payload)
    try {
      const response = await fetch("/api/taxi-records", {
        method: "POST",
        headers: headers(),
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ tableId, baseRevision: revision, ...calculation.payload }),
      })
      if (response.status === 409) {
        setRevision(undefined)
        setConflict(true)
        await read(false, true)
        return
      }
      if (!response.ok) {
        setMessage(
          response.status === 403
            ? "このテーブルには保存できません。参加状況を確認してください。"
            : "保存できませんでした。入力を確認して再試行してください。",
        )
        return
      }
      const { data } = await response.json()
      if (!data?.id) throw new Error("missing revision")
      setRevision(data.id)
      setSaved(sent)
      setLatestTotal(calculation.result.totalFare)
      setMessage("テーブルに保存しました。")
      setConflict(false)
    } catch {
      setRevision(undefined)
      setMessage("保存結果を確認できません。入力を残したまま、保存状態を再確認できます。")
    } finally {
      posting.current = false
      setSaving(false)
    }
  }
  return { saving, reading, message, revision, saved, latestTotal, conflict, read, save }
}
