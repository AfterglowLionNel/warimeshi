"use client"

import { useCallback, useEffect, useState } from "react"
import type { Provider } from "@/lib/ai-setup"

export type Grant = {
  id: string
  name: string
  scope: string
  createdAt: string
  lastUsedAt: string | null
  active: boolean
  provider: Provider | null
}
type Result =
  { status: "ready"; grants: Grant[] } | { status: "loading" | "off" | "error" | "signed-out" }

// A provider opens in another tab. Only the server can say whether it finished.
export function useAiConnections({ paused = false, signedIn = true } = {}) {
  const [result, setResult] = useState<Result>({ status: signedIn ? "loading" : "signed-out" })
  const [retry, setRetry] = useState(0)
  const reload = useCallback(() => {
    setResult({ status: "loading" })
    setRetry(value => value + 1)
  }, [])

  useEffect(() => {
    if (paused) return
    let pending: AbortController | undefined
    async function load() {
      if (document.hidden) return
      pending?.abort()
      const controller = new AbortController()
      pending = controller
      try {
        const res = await fetch("/api/oauth/grants", {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        })
        if (controller.signal.aborted) return
        if (res.status === 401) return setResult({ status: "signed-out" })
        if (res.status === 404) return setResult({ status: "off" })
        if (!res.ok) throw new Error()
        const { grants } = await res.json()
        if (!Array.isArray(grants)) throw new Error()
        if (!controller.signal.aborted) setResult({ status: "ready", grants })
      } catch {
        if (!controller.signal.aborted) setResult({ status: "error" })
      }
    }
    if (signedIn || retry) void load()
    // The original tab may have been signed out before the user granted access.
    let timer: number
    function resume() {
      window.clearTimeout(timer)
      if (!document.hidden) timer = window.setTimeout(load, 120)
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) resume()
    }
    window.addEventListener("pageshow", restored)
    window.addEventListener("focus", resume)
    document.addEventListener("visibilitychange", resume)
    return () => {
      pending?.abort()
      window.clearTimeout(timer)
      window.removeEventListener("pageshow", restored)
      window.removeEventListener("focus", resume)
      document.removeEventListener("visibilitychange", resume)
    }
  }, [paused, retry, signedIn])
  const grants = result.status === "ready" ? result.grants : []
  return { result, grants, reload, setResult }
}
