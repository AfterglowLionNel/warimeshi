"use client"

import { useEffect, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"

// The page can stay open overnight. Hide the expired shortcut even when offline,
// then let the server select another open table, if there is one.
export function CurrentTable({
  closesAt,
  children,
  fallback,
}: {
  closesAt: string | null
  children: ReactNode
  fallback: ReactNode
}) {
  const router = useRouter()
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    const deadline = closesAt ? Date.parse(closesAt) : Infinity
    let timer: number | undefined
    function check(resumed = false) {
      window.clearTimeout(timer)
      const left = deadline - Date.now()
      if (left <= 0) setExpired(true)
      else if (Number.isFinite(left))
        timer = window.setTimeout(check, Math.min(left + 1, 2147483647))
      if (left <= 0 || resumed) router.refresh()
    }
    function visible() {
      if (!document.hidden) check(true)
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) check(true)
    }
    check()
    document.addEventListener("visibilitychange", visible)
    window.addEventListener("online", visible)
    window.addEventListener("pageshow", restored)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", visible)
      window.removeEventListener("online", visible)
      window.removeEventListener("pageshow", restored)
    }
  }, [closesAt, router])

  return expired ? fallback : children
}
