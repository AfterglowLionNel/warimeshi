"use client"

import { useRef, type ReactNode } from "react"
import Link from "next/link"
import { ArrowRight, CircleHelp, X } from "lucide-react"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import "./instructions.css"

export interface Help {
  title: string
  wide?: boolean
  children: ReactNode
}

/** 元の画面の上に開く使い方。閉じると、画面の入力とスクロール位置を残したまま、押したボタンへ戻る。 */
export function HelpDialog({
  title,
  wide = false,
  children,
  label = title,
  className = "how-button",
}: Help & { label?: string; className?: string }) {
  const opener = useRef<HTMLButtonElement>(null)
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" ref={opener} className={className}>
          <CircleHelp size={18} aria-hidden />
          {label}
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
          <Link className="action-link help-more" href="/guide">
            ほかの使い方を見る
            <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  )
}
