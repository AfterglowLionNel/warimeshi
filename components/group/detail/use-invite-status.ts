"use client"

import { useEffect, useState } from "react"
import type { TableView } from "@/lib/services/table-view"

export type InvitationTable = TableView["table"] & { invite_password: string | null }

const localTime = new Intl.DateTimeFormat("ja-JP", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tokyo",
})

// Both dialogs remain accurate if an automatic deadline passes while they are open.
export function useInviteStatus(table: InvitationTable) {
  const [now, setNow] = useState(Date.now)
  const closeAt = table.auto_lock_at ? Date.parse(table.auto_lock_at) : Infinity
  const expiresAt = table.invite_token_expires_at
    ? Date.parse(table.invite_token_expires_at)
    : Infinity
  const cutoff = Math.min(closeAt, expiresAt)
  useEffect(() => {
    let timer: number
    function update() {
      window.clearTimeout(timer)
      const time = Date.now()
      setNow(time)
      const next = Math.min(
        closeAt > time ? closeAt : Infinity,
        expiresAt > time ? expiresAt : Infinity,
      )
      if (Number.isFinite(next))
        timer = window.setTimeout(update, Math.min(next - time + 1, 2147483647))
    }
    update()
    document.addEventListener("visibilitychange", update)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", update)
    }
  }, [closeAt, expiresAt])
  return {
    locked: table.is_locked || now >= closeAt,
    expired: now >= expiresAt,
    until: Number.isFinite(cutoff) ? localTime.format(cutoff) : null,
    automatic: !table.is_locked && now >= closeAt,
    reopenUntil: expiresAt < now + 12 * 3600000 ? localTime.format(expiresAt) : null,
  }
}
