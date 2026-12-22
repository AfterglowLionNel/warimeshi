"use client"

import { useEffect, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { X } from "lucide-react"

export function AiNotice({ preference, signedIn, children }: {
  preference: string; signedIn: boolean; children: ReactNode
}) {
  const [closed, setClosed] = useState(false)
  const router = useRouter()

  // Returning from the provider's consent tab may change the account's connection.
  useEffect(() => {
    if (!signedIn || closed) return
    const check = () => { if (!document.hidden) router.refresh() }
    document.addEventListener("visibilitychange", check)
    return () => document.removeEventListener("visibilitychange", check)
  }, [signedIn, closed, router])

  if (closed || !children) return null
  return <div className="ai-notice">
    {children}
    <button type="button" aria-label="写真や会話から記録の案内を閉じる" onClick={() => {
      setClosed(true)
      try {
        const secure = location.protocol === "https:" ? "; Secure" : ""
        document.cookie = preference + "=1; Path=/; SameSite=Lax; Max-Age=31536000" + secure
        router.refresh()
      } catch { /* The current view can still be dismissed without storage. */ }
    }}><X size={17} aria-hidden /></button>
  </div>
}
