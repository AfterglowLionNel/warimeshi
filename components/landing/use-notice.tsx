"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { X } from "lucide-react"

/** 案内を閉じた状態。閉じたことは Cookie に残し、次からはサーバーが案内を出さない。 */
export function useNotice(preference: string) {
  const [closed, setClosed] = useState(false)
  const router = useRouter()
  function close() {
    setClosed(true)
    try {
      const secure = location.protocol === "https:" ? "; Secure" : ""
      document.cookie = preference + "=1; Path=/; SameSite=Lax; Max-Age=31536000" + secure
      router.refresh()
    } catch {
      /* The current view can still be dismissed without storage. */
    }
  }
  return { closed, close }
}

export function CloseNotice({ label, onClose }: { label: string; onClose: () => void }) {
  return (
    <button type="button" className="notice-close" aria-label={label} onClick={onClose}>
      <X size={17} aria-hidden />
    </button>
  )
}
