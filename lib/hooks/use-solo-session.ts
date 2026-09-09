"use client"

import { useState, useEffect, useCallback } from "react"
import type { SoloSession, SoloOrder } from "@/lib/types/solo"
import { orderTotal } from "@/lib/utils/money"

const STORAGE_PREFIX = "solo-session-"
const MEMO_PREFIX = "solo-memo-"

function readSession(key: string): SoloSession | null {
  const raw = localStorage.getItem(key)
  if (raw === null) return null
  const value = JSON.parse(raw) as SoloSession
  if (!value || typeof value.name !== "string" || !Array.isArray(value.orders) || value.orders.some(o => !o || typeof o.id !== "string" || typeof o.itemName !== "string" || !Number.isSafeInteger(o.lineTotal))) {
    throw new Error("保存データを読み込めません。データは消さずに保持しています。")
  }
  const memo = localStorage.getItem(MEMO_PREFIX + key.slice(STORAGE_PREFIX.length))
  return { ...value, memo: memo ?? value.memo }
}

export function useSoloSession(sessionId: string) {
  const [session, setSession] = useState<SoloSession | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [storageError, setStorageError] = useState<string | null>(null)
  const storageKey = `${STORAGE_PREFIX}${sessionId}`
  const fail = useCallback((error: unknown) => {
    setStorageError(error instanceof Error && (error instanceof RangeError || error.message.startsWith("保存データ")) ? error.message : "端末に保存できません。ブラウザーの保存設定・空き容量を確認して再試行してください。入力はこの画面に保持しています。")
  }, [])

  const reload = useCallback(() => {
    try { setSession(readSession(storageKey)); setStorageError(null) }
    catch (error) { fail(error) }
  }, [storageKey, fail])

  useEffect(() => {
    let active = true
    setIsLoading(true)
    const init = async () => {
      try {
        if (!navigator.locks) throw new Error("Storage lock unavailable")
        await navigator.locks.request(storageKey, () => {
          const stored = readSession(storageKey)
          if (stored) { if (active) setSession(stored); return }
          const created: SoloSession = { name: `セッション ${new Date().toLocaleDateString("ja-JP")}`, createdAt: Date.now(), lastModified: Date.now(), orders: [] }
          localStorage.setItem(storageKey, JSON.stringify(created))
          if (active) setSession(created)
        })
      } catch (error) { if (active) fail(error) }
      finally { if (active) setIsLoading(false) }
    }
    void init()
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === MEMO_PREFIX + sessionId || event.key === null) reload()
    }
    window.addEventListener("storage", onStorage)
    return () => { active = false; window.removeEventListener("storage", onStorage) }
  }, [storageKey, sessionId, reload, fail])

  // Read the latest version under a browser-wide lock, then apply only this action.
  const change = useCallback(async (mutate: (latest: SoloSession) => SoloSession) => {
    try {
      if (!navigator.locks) throw new Error("Storage lock unavailable")
      await navigator.locks.request(storageKey, () => {
        const latest = readSession(storageKey)
        if (!latest) throw new Error("保存データが別の画面で削除されています。新しい記録を作成してください。")
        const next = { ...mutate(latest), lastModified: Date.now() }
        localStorage.setItem(storageKey, JSON.stringify(next))
        setSession(next)
      })
      setStorageError(null)
      return true
    } catch (error) { fail(error); return false }
  }, [storageKey, fail])

  const addOrder = useCallback((order: Omit<SoloOrder, "id" | "lineTotal" | "createdAt">) => change(latest => ({
    ...latest, orders: [...latest.orders, { ...order, id: crypto.randomUUID(), lineTotal: orderTotal(order.unitPrice, order.quantity), createdAt: Date.now() }],
  })), [change])
  const updateOrder = useCallback((id: string, updates: Partial<Omit<SoloOrder, "id" | "lineTotal" | "createdAt">>) => change(latest => ({
    ...latest, orders: latest.orders.map(order => { if (order.id !== id) return order; const next = { ...order, ...updates }; return { ...next, lineTotal: orderTotal(next.unitPrice, next.quantity) } }),
  })), [change])
  const deleteOrder = useCallback((id: string) => change(latest => ({ ...latest, orders: latest.orders.filter(order => order.id !== id) })), [change])
  const clearAllOrders = useCallback(() => change(latest => ({ ...latest, orders: [] })), [change])
  const updateSessionName = useCallback((name: string) => change(latest => ({ ...latest, name })), [change])
  // A separate synchronous key makes text durable before navigation and cannot
  // overwrite an order added by another tab. Legacy inline memo remains readable.
  const updateMemo = useCallback((memo: string) => {
    try {
      if (!localStorage.getItem(storageKey)) throw new Error("保存データが削除されています。")
      localStorage.setItem(MEMO_PREFIX + sessionId, memo)
      setSession(latest => latest ? { ...latest, memo } : latest)
      setStorageError(null)
      return true
    } catch (error) { fail(error); return false }
  }, [sessionId, storageKey, fail])
  return { session, isLoading, storageError, reload, addOrder, updateOrder, deleteOrder, clearAllOrders, updateSessionName, updateMemo }
}

export function getAllSoloSessions(): Array<{ id: string; session: SoloSession }> {
  if (typeof window === "undefined") return []
  const sessions: Array<{ id: string; session: SoloSession }> = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(STORAGE_PREFIX)) {
      const session = readSession(key)
      if (session) sessions.push({ id: key.slice(STORAGE_PREFIX.length), session })
    }
  }
  return sessions.sort((a, b) => b.session.lastModified - a.session.lastModified)
}

export async function deleteSoloSession(sessionId: string): Promise<void> {
  if (!navigator.locks) throw new Error("端末の保存機能を利用できません")
  await navigator.locks.request(STORAGE_PREFIX + sessionId, () => {
    localStorage.removeItem(STORAGE_PREFIX + sessionId)
    localStorage.removeItem(MEMO_PREFIX + sessionId)
  })
}
