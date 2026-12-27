"use client"

import { useRef, type ReactNode } from "react"
import { ChevronRight } from "lucide-react"
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

export function DetailDialog({
  label,
  title = label,
  children,
}: {
  label: string
  title?: string
  children: ReactNode
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button ref={trigger} type="button" className="action-link detail-link">
          {label}
          <ChevronRight size={16} aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent
        className="detail-dialog"
        aria-describedby={undefined}
        onCloseAutoFocus={event => {
          event.preventDefault()
          trigger.current?.focus({ preventScroll: true })
        }}
      >
        <DialogTitle className="pr-9">{title}</DialogTitle>
        <div className="detail-body" tabIndex={0} role="region" aria-label={title}>
          {children}
        </div>
      </DialogContent>
      <noscript>
        <div className="space-y-3">{children}</div>
      </noscript>
    </Dialog>
  )
}
