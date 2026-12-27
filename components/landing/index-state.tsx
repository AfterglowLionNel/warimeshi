"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { getGuestToken, validateGuestToken } from "@/lib/guest/guest-session"
import { LogoutButton } from "@/components/auth/logout-control"
import type { TableIndex } from "@/lib/services/table-index"

// Older installations only have a token in storage. A successful GET restores the HttpOnly cookie.
export function IndexState({ status }: { status: TableIndex["status"] }) {
  const [failed, setFailed] = useState(false)
  const router = useRouter()
  useEffect(() => {
    const token = status === "public" && getGuestToken()
    if (!token) return
    let current = true
    void validateGuestToken(token).then(result => {
      if (!current) return
      if (result.valid) router.refresh()
      else if (result.retryable) setFailed(true)
    })
    return () => {
      current = false
    }
  }, [status, router])

  if (status === "missing")
    return (
      <div role="alert" className="mb-6">
        <p>アカウントを確認できません。ログアウトしてから、もう一度ログインしてください。</p>
        <LogoutButton />
      </div>
    )
  if (failed || status === "failed")
    return (
      <div role="alert" className="mb-6">
        <p>参加中のテーブルを読み込めませんでした。通信を確認してください。</p>
        <button type="button" className="action-link" onClick={() => window.location.reload()}>
          再読み込み
        </button>
      </div>
    )
  return null
}
