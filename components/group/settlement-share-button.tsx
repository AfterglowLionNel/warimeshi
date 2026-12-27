"use client"

import { useRef, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Share2, Copy, Check, Download } from "lucide-react"
import { payeeNoteParts } from "@/lib/utils/payee-note"
import { toast } from "sonner"
import { formatSettlement, formatSettlementSummary } from "@/lib/utils/format-settlement"
import { ReceiptImage, type ReceiptContent } from "./checkout/receipt-image"
import {
  copyText,
  downloadFile,
  drawReceipt,
  isShareCancelled,
  shareImage,
} from "./checkout/share-receipt"

interface SettlementShareButtonProps extends ReceiptContent {
  perPerson: number
  recordUrl?: string | null
  // 店に払った人が複数いるときだけ渡す。
  payers?: { name: string; amount: number }[]
}

export function SettlementShareButton({
  perPerson,
  recordUrl = null,
  payers,
  ...receipt
}: SettlementShareButtonProps) {
  const { tableName, entries, memberSummaries, payeeNote } = receipt
  const [manual, setManual] = useState(false)
  const [isCopied, setIsCopied] = useState(false)
  const [isImageSharing, setIsImageSharing] = useState(false)
  const imageRef = useRef<HTMLDivElement | null>(null)

  if (entries.length === 0 && memberSummaries.length === 0) return null

  const details = { ...receipt, recordUrl, payers }
  const text = formatSettlement(tableName, perPerson, entries, details)
  // LINE には短い文面を送る。内訳は記録ページのリンクで見てもらう。
  const summary = formatSettlementSummary(tableName, details)
  const lineUrl = `https://line.me/R/share?text=${encodeURIComponent(summary)}`
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function"

  const handleShare = async () => {
    if (canNativeShare) {
      try {
        await navigator.share({ text })
        return
      } catch (error) {
        if (isShareCancelled(error)) return
      }
    }
    try {
      await copyText(text)
      toast.success("内訳をコピーしました。送りたいアプリに貼り付けてください")
    } catch {
      setManual(true)
    }
  }

  const handleCopy = async () => {
    try {
      await copyText(text)
      setIsCopied(true)
      toast.success("割り勘結果をコピーしました")
      setTimeout(() => setIsCopied(false), 2000)
    } catch {
      setManual(true)
    }
  }

  const handleImageShare = async () => {
    if (!imageRef.current || isImageSharing) return
    setIsImageSharing(true)
    try {
      const image = await drawReceipt(imageRef, tableName)
      if (!image) return
      const shared = await shareImage(image, text)
      if (shared) return
      downloadFile(image)
      toast.success("画像のダウンロードを開始しました")
    } catch (error) {
      if (isShareCancelled(error)) return
      console.error("Failed to share settlement image", error)
      toast.error("画像共有に失敗しました")
    } finally {
      setIsImageSharing(false)
    }
  }

  return (
    <>
      <section aria-label="共有" className="space-y-3 border-t border-[var(--wm-line)] pt-3">
        <PayeeNoteText note={payeeNote} />
        <div className="checkout-dock">
          <div className="share-row">
            <a href={lineUrl} target="_blank" rel="noopener noreferrer" className="main-action">
              LINEで送る
            </a>
            <button
              type="button"
              className="plain-action"
              onClick={handleCopy}
              aria-label="内訳をコピー"
            >
              {isCopied ? <Check size={19} aria-hidden /> : <Copy size={19} aria-hidden />}コピー
            </button>
            <button
              type="button"
              className="plain-action"
              onClick={handleImageShare}
              disabled={isImageSharing}
              aria-label="画像で保存"
            >
              <Download size={19} aria-hidden />
              {isImageSharing ? "作成中" : "画像"}
            </button>
          </div>
        </div>
        {canNativeShare && (
          <button type="button" className="action-link" onClick={handleShare}>
            <Share2 size={17} aria-hidden />
            ほかのアプリで共有
          </button>
        )}
        <ManualCopyDialog open={manual} onOpenChange={setManual} text={text} />
      </section>

      <div className="pointer-events-none fixed left-[-10000px] top-0" aria-hidden="true">
        <ReceiptImage ref={imageRef} {...receipt} />
      </div>
    </>
  )
}

function PayeeNoteText({ note }: { note?: string | null }) {
  const parts = payeeNoteParts(note)
  if (parts.length === 0) return null
  return (
    <div className="rounded-[12px] border border-[var(--wm-line)] bg-card px-3.5 py-2.5">
      <div className="text-[12px] font-semibold text-[var(--wm-ink-3)]">受け取り先</div>
      <p className="mt-0.5 whitespace-pre-wrap break-all text-[14px]">
        {parts.map((part, i) =>
          part.href ? (
            <a
              key={i}
              href={part.href}
              rel="noopener noreferrer"
              target="_blank"
              className="font-medium underline underline-offset-4"
            >
              {part.text}
            </a>
          ) : (
            <span key={i}>{part.text}</span>
          ),
        )}
      </p>
    </div>
  )
}

function ManualCopyDialog({
  open,
  onOpenChange,
  text,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  text: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>内訳をコピー</DialogTitle>
        <DialogDescription>
          自動でコピーできませんでした。下の文章を選択してコピーしてください。
        </DialogDescription>
        <textarea
          className="straight-input"
          rows={10}
          autoFocus
          readOnly
          value={text}
          aria-label="会計の内訳"
          onFocus={e => e.target.select()}
        />
      </DialogContent>
    </Dialog>
  )
}
