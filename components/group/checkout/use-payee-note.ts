import { useEffect, useState } from "react"
import { toast } from "sonner"
import { menuHeaders } from "@/lib/menu/client"

const STORAGE_KEY = "wm-payee-note"

export type PayeeNote = ReturnType<typeof usePayeeNote>

/** 受け取り先（振込先や送金先のID）の入力と保存。 */
export function usePayeeNote(
  tableId: string,
  payeeNote: string | null,
  setPayeeNote: (value: string | null) => void,
) {
  const [input, setInput] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [previous, setPrevious] = useState("")

  // 前回の会計で書いた受け取り先を、この端末に覚えておく。
  useEffect(() => {
    try {
      setPrevious(localStorage.getItem(STORAGE_KEY) || "")
    } catch {
      /* 覚えていなくても動く */
    }
  }, [])

  async function save(value: string) {
    if (saving) return
    setSaving(true)
    try {
      const res = await fetch(`/api/tables/${tableId}`, {
        method: "PATCH",
        headers: menuHeaders(),
        body: JSON.stringify({ payeeNote: value.trim() || null }),
        signal: AbortSignal.timeout(15000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "受け取り先を保存できませんでした")
      setPayeeNote(data.payee_note ?? null)
      setInput(null)
      try {
        if (data.payee_note) {
          localStorage.setItem(STORAGE_KEY, data.payee_note)
          setPrevious(data.payee_note)
        }
      } catch {
        /* 覚えていなくても動く */
      }
      toast.success(data.payee_note ? "受け取り先を保存しました" : "受け取り先を消しました")
    } catch (error) {
      toast.error(saveErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  return {
    value: input ?? payeeNote ?? "",
    setValue: setInput,
    saved: payeeNote,
    previous,
    saving,
    save,
  }
}

export function saveErrorMessage(error: unknown) {
  return error instanceof Error && error.name !== "TimeoutError"
    ? error.message
    : "保存結果を確認できません。再読み込みして確認してください。"
}
