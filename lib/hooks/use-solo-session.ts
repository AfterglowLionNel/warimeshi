"use client"

import { useState, useEffect, useCallback } from "react"
import type { SoloSession, SoloOrder } from "@/lib/types/solo"
import { orderTotal } from "@/lib/utils/money"
import {
  applySoloOrderUpdate,
  removeSoloOrder,
  restoreSoloOrder,
  type SoloOrderChanges,
} from "@/lib/utils/solo-order"

const STORAGE_PREFIX = "solo-session-"
const MEMO_PREFIX = "solo-memo-"

function readSession(key: string): SoloSession | null {
  const raw = localStorage.getItem(key)
  if (raw === null) return null
  let value: SoloSession
  try {
    value = JSON.parse(raw) as SoloSession
  } catch {
    throw new Error("保存データを読み込めません。元の記録は保持しています。")
  }
  if (
    !value ||
    typeof value.name !== "string" ||
    !Array.isArray(value.orders) ||
    (value.memo != null && typeof value.memo !== "string") ||
    value.orders.some(
      o =>
        !o ||
        typeof o.id !== "string" ||
        typeof o.itemName !== "string" ||
        !Number.isSafeInteger(o.unitPrice) ||
        o.unitPrice < 0 ||
        !Number.isSafeInteger(o.quantity) ||
        o.quantity < 1 ||
        o.quantity * o.unitPrice !== o.lineTotal ||
        !Number.isSafeInteger(o.lineTotal),
    ) ||
    new Set(value.orders.map(o => o.id)).size !== value.orders.length ||
    !Number.isSafeInteger(value.orders.reduce((sum, o) => sum + o.lineTotal, 0))
  ) {
    throw new Error("保存データを読み込めません。元の記録は保持しています。")
  }
  const memo = localStorage.getItem(MEMO_PREFIX + key.slice(STORAGE_PREFIX.length))
  return { ...value, memo: memo ?? value.memo }
}

function withLock<T>(key: string, work: () => T): Promise<T> {
  if (!navigator.locks)
    throw new Error("保存データを安全に更新できません。ブラウザーの保存設定を確認してください。")
  return navigator.locks.request(key, work)
}

export async function createSoloSession() {
  const time = Date.now()
  const id = `solo-${time}-${crypto.randomUUID()}`
  const key = STORAGE_PREFIX + id
  await withLock(key, () => {
    const date = new Date(time)
    const name = `${date.getMonth() + 1}月${date.getDate()}日の記録`
    const session: SoloSession = { name, createdAt: time, lastModified: time, orders: [] }
    localStorage.setItem(key, JSON.stringify(session))
  })
  return id
}

export function useSoloSession(sessionId: string) {
  const [session, setSession] = useState<SoloSession | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [storageError, setStorageError] = useState<string | null>(null)
  const storageKey = `${STORAGE_PREFIX}${sessionId}`
  const fail = useCallback((error: unknown) => {
    setStorageError(
      error instanceof Error &&
        (error instanceof RangeError || error.message.startsWith("保存データ"))
        ? error.message
        : "この端末に保存できませんでした。ブラウザーの保存の設定と空き容量を確認して、もう一度お試しください。入力した内容はこの画面に残っています。",
    )
  }, [])

  const reload = useCallback(() => {
    try {
      setSession(readSession(storageKey))
      setStorageError(null)
    } catch (error) {
      fail(error)
    } finally {
      setIsLoading(false)
    }
  }, [storageKey, fail])

  useEffect(() => {
    reload()
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === MEMO_PREFIX + sessionId || event.key === null)
        reload()
    }
    window.addEventListener("storage", onStorage)
    window.addEventListener("pageshow", reload)
    return () => {
      window.removeEventListener("storage", onStorage)
      window.removeEventListener("pageshow", reload)
    }
  }, [storageKey, sessionId, reload])

  // Read the latest version under a browser-wide lock, then apply only this action.
  const change = useCallback(
    async (mutate: (latest: SoloSession) => SoloSession) => {
      try {
        await withLock(storageKey, () => {
          const latest = readSession(storageKey)
          if (!latest)
            throw new Error(
              "保存データが別の画面で削除されています。新しい記録を作成してください。",
            )
          const next = { ...mutate(latest), lastModified: Date.now() }
          if (!Number.isSafeInteger(next.orders.reduce((sum, o) => sum + o.lineTotal, 0))) {
            throw new RangeError("合計額が大きすぎます。金額と数量を確認してください。")
          }
          // The memo is stored separately. Preserve only legacy inline text when there is no separate key.
          if (localStorage.getItem(MEMO_PREFIX + sessionId) !== null) delete next.memo
          localStorage.setItem(storageKey, JSON.stringify(next))
          setSession({ ...next, memo: latest.memo })
        })
        setStorageError(null)
        return true
      } catch (error) {
        fail(error)
        return false
      }
    },
    [storageKey, sessionId, fail],
  )

  const addOrder = useCallback(
    (order: Omit<SoloOrder, "id" | "lineTotal" | "createdAt">) =>
      change(latest => ({
        ...latest,
        orders: [
          ...latest.orders,
          {
            ...order,
            id: crypto.randomUUID(),
            lineTotal: orderTotal(order.unitPrice, order.quantity),
            createdAt: Date.now(),
          },
        ],
      })),
    [change],
  )
  const updateOrder = useCallback(
    (id: string, updates: SoloOrderChanges, expected: SoloOrder) =>
      change(latest => ({
        ...latest,
        orders: applySoloOrderUpdate(latest.orders, id, updates, expected),
      })),
    [change],
  )
  const deleteOrder = useCallback(
    (order: SoloOrder) =>
      change(latest => ({
        ...latest,
        orders: removeSoloOrder(latest.orders, order),
      })),
    [change],
  )
  const undoDelete = useCallback(
    (order: SoloOrder) =>
      change(latest => ({
        ...latest,
        orders: restoreSoloOrder(latest.orders, order),
      })),
    [change],
  )
  const clearAllOrders = useCallback(
    (expected: SoloOrder[]) =>
      change(latest => {
        if (JSON.stringify(latest.orders) !== JSON.stringify(expected))
          throw new Error("保存データが変更されています。最新の注文を確認してください。")
        return { ...latest, orders: [] }
      }),
    [change],
  )
  const updateSessionName = useCallback(
    (name: string, expected: string) =>
      change(latest => {
        if (expected !== latest.name)
          throw new Error("保存データの名前が変わっています。最新の記録を確認してください。")
        return { ...latest, name }
      }),
    [change],
  )
  // A separate synchronous key makes text durable before navigation and cannot
  // overwrite an order added by another tab. Legacy inline memo remains readable.
  const updateMemo = useCallback(
    (memo: string, expected: string) => {
      try {
        const latest = readSession(storageKey)
        if (!latest) throw new Error("保存データが削除されています。")
        if ((latest.memo ?? "") !== expected && latest.memo !== memo)
          throw new Error("保存データのメモが別の画面で変更されました。入力を残しています。")
        localStorage.setItem(MEMO_PREFIX + sessionId, memo)
        setSession(latest => (latest ? { ...latest, memo } : latest))
        setStorageError(null)
        return true
      } catch (error) {
        fail(error)
        return false
      }
    },
    [sessionId, storageKey, fail],
  )
  return {
    session,
    isLoading,
    storageError,
    reload,
    addOrder,
    updateOrder,
    deleteOrder,
    undoDelete,
    clearAllOrders,
    updateSessionName,
    updateMemo,
  }
}

export type SoloEntry = { id: string; session: SoloSession }

export function getAllSoloSessions() {
  const sessions: SoloEntry[] = []
  let unreadable = 0
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(STORAGE_PREFIX)) continue
    try {
      const session = readSession(key)
      const id = key.slice(STORAGE_PREFIX.length)
      if (session && id && id !== "history" && id !== "." && id !== "..")
        sessions.push({ id, session })
      else unreadable++
    } catch {
      unreadable++
    }
  }
  sessions.sort((a, b) => (b.session.lastModified || 0) - (a.session.lastModified || 0))
  return { sessions, unreadable }
}

export async function deleteSoloSession({ id, session }: SoloEntry): Promise<void> {
  const key = STORAGE_PREFIX + id
  await withLock(key, () => {
    if (JSON.stringify(readSession(key)) !== JSON.stringify(session)) {
      throw new Error("保存データが変更されています。最新の記録を確認してください。")
    }
    localStorage.removeItem(key)
    localStorage.removeItem(MEMO_PREFIX + id)
  })
}
