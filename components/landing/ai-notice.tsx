"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { X } from "lucide-react"

export function AiNotice({
  preference,
  signedIn,
  children,
}: {
  preference: string
  signedIn: boolean
  children: ReactNode
}) {
  const [closed, setClosed] = useState(false)
  const started = useRef(false)
  const router = useRouter()

  // Returning from the provider's consent tab may change the account's connection.
  useEffect(() => {
    if (closed) return
    let timer: number
    const check = () => {
      window.clearTimeout(timer)
      if (!document.hidden && (signedIn || started.current))
        timer = window.setTimeout(() => router.refresh(), 120)
    }
    window.addEventListener("focus", check)
    document.addEventListener("visibilitychange", check)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("focus", check)
      document.removeEventListener("visibilitychange", check)
    }
  }, [signedIn, closed, router])

  if (closed || !children) return null
  return (
    <div
      className="ai-notice"
      onClickCapture={e => {
        if (e.target instanceof Element && e.target.closest(".ai-options")) started.current = true
      }}
    >
      {children}
      <button
        type="button"
        aria-label="写真や会話から記録の案内を閉じる"
        onClick={() => {
          setClosed(true)
          try {
            const secure = location.protocol === "https:" ? "; Secure" : ""
            document.cookie = preference + "=1; Path=/; SameSite=Lax; Max-Age=31536000" + secure
            router.refresh()
          } catch {
            /* The current view can still be dismissed without storage. */
          }
        }}
      >
        <X size={17} aria-hidden />
      </button>
    </div>
  )
}
