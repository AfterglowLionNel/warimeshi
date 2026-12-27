"use client"

import { useRef, type ReactNode } from "react"
import { CircleHelp, X } from "lucide-react"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import "./instructions.css"

export function HelpDialog({
  title,
  compact = false,
  wide = false,
  children,
}: {
  title: string
  compact?: boolean
  wide?: boolean
  children: ReactNode
}) {
  const opener = useRef<HTMLButtonElement>(null)
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          ref={opener}
          className={compact ? "how-button compact-help" : "how-button"}
          aria-label={title}
        >
          <CircleHelp size={17} aria-hidden />
          <span>{compact ? "使い方" : title}</span>
        </button>
      </DialogTrigger>
      <DialogContent
        className={wide ? "help-dialog wide-help" : "help-dialog"}
        aria-describedby={undefined}
        showCloseButton={false}
        onCloseAutoFocus={event => {
          event.preventDefault()
          opener.current?.focus({ preventScroll: true })
        }}
      >
        <div className="help-dialog-head">
          <DialogTitle>{title}</DialogTitle>
          <DialogClose type="button">
            <X size={17} aria-hidden />
            閉じる
          </DialogClose>
        </div>
        <div className="help-dialog-body" tabIndex={0} role="region" aria-label="操作手順">
          {children}
        </div>
      </DialogContent>
    </Dialog>
  )
}
