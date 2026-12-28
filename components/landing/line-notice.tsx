"use client"

import type { ReactNode } from "react"
import { CloseNotice, useNotice } from "./use-notice"

export function LineNotice({ preference, children }: { preference: string; children: ReactNode }) {
  const { closed, close } = useNotice(preference)
  if (closed) return null
  return (
    <div className="entry-notice">
      {children}
      <CloseNotice label="LINEの案内を閉じる" onClose={close} />
    </div>
  )
}
