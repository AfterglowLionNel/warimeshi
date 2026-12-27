"use client"

import { useEffect, useRef, useCallback, useState } from "react"

export type TableEventType =
  | "order:created"
  | "order:updated"
  | "order:deleted"
  | "member:joined"
  | "member:left"
  | "payment:updated"
  | "table:updated"

interface TableEvent {
  type: TableEventType
  tableId: string
  data?: unknown
  timestamp: number
}

interface UseTableEventsOptions {
  tableId: string
  onEvent: (event: TableEvent) => void
  fallbackInterval?: number
}

export function useTableEvents({
  tableId,
  onEvent,
  fallbackInterval = 30000,
}: UseTableEventsOptions) {
  const [connected, setConnected] = useState<boolean | null>(null)
  const eventSourceRef = useRef<EventSource | null>(null)
  const fallbackRef = useRef<NodeJS.Timeout | null>(null)
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const generationRef = useRef(0)
  const onEventRef = useRef(onEvent)
  const retryCountRef = useRef(0)
  const MAX_RETRY_DELAY = 60000 // 最大60秒
  onEventRef.current = onEvent

  const startSSE = useCallback(() => {
    if (!tableId) return
    const generation = generationRef.current
    eventSourceRef.current?.close()

    // ゲストトークンは HttpOnly Cookie で送られる (同一オリジンなので自動付与)。
    // URL クエリでトークンを渡すと Nginx / Next.js のアクセスログに残るため、Cookie を採用。
    const url = `/api/tables/${tableId}/events`
    const es = new EventSource(url)
    eventSourceRef.current = es

    es.onopen = () => {
      if (generation !== generationRef.current) return
      setConnected(true)
      retryCountRef.current = 0 // 接続成功時にリセット
    }

    es.onmessage = e => {
      if (generation !== generationRef.current) return
      try {
        const event = JSON.parse(e.data) as TableEvent
        onEventRef.current(event)
      } catch {
        // ignore parse errors (ping messages etc)
      }
    }

    es.onerror = () => {
      es.close()
      if (generation !== generationRef.current) return
      eventSourceRef.current = null
      setConnected(false)

      // Fallback to polling
      if (!fallbackRef.current) {
        fallbackRef.current = setInterval(() => {
          onEventRef.current({ type: "order:updated", tableId, timestamp: Date.now() })
        }, fallbackInterval)
      }

      // 指数バックオフで再接続（5s → 10s → 20s → 40s、最大60s）
      const delay = Math.min(5000 * Math.pow(2, retryCountRef.current), MAX_RETRY_DELAY)
      retryCountRef.current++

      if (reconnectRef.current) clearTimeout(reconnectRef.current)
      reconnectRef.current = setTimeout(() => {
        reconnectRef.current = null
        if (generation === generationRef.current && !eventSourceRef.current) {
          startSSE()
        }
      }, delay)
    }
  }, [tableId, fallbackInterval])

  useEffect(() => {
    const generation = generationRef.current
    startSSE()
    // Multiple server workers cannot share the in-process emitter. Reconcile even while SSE is connected.
    if (!fallbackRef.current)
      fallbackRef.current = setInterval(() => {
        if (document.visibilityState === "visible")
          onEventRef.current({ type: "order:updated", tableId, timestamp: Date.now() })
      }, fallbackInterval)

    return () => {
      generationRef.current = generation + 1
      if (reconnectRef.current) clearTimeout(reconnectRef.current)
      reconnectRef.current = null
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
        eventSourceRef.current = null
      }
      if (fallbackRef.current) {
        clearInterval(fallbackRef.current)
        fallbackRef.current = null
      }
    }
  }, [startSSE, tableId, fallbackInterval])

  return { connected: connected === true, disconnected: connected === false }
}
