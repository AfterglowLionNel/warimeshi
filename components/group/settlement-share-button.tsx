"use client"

import type { Bill } from "@/lib/utils/billing"
import { BillBreakdown } from "./bill-breakdown"
import { useRef, useState } from "react"
import html2canvas from "html2canvas"
import { Button } from "@/components/ui/button"
import { Share2, Copy, Check, Download, ExternalLink } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { payeeNoteParts } from "@/lib/utils/payee-note"
import { toast } from "sonner"
import {
  breakdownHeading,
  formatEventDate,
  formatSettlement,
  formatSettlementSummary,
  type SettlementBreakdownMember,
  type SettlementEntry,
  type SettlementMemberSummary,
} from "@/lib/utils/format-settlement"

interface SettlementShareButtonProps {
  bill?: Bill | null
  tableName: string
  eventDate?: string | null
  perPerson: number
  entries: SettlementEntry[]
  totalAmount?: number
  payerName?: string | null
  adjustmentSummary?: string | null
  memberSummaries?: (SettlementMemberSummary & { color?: string })[]
  breakdowns?: (SettlementBreakdownMember & { color?: string })[]
  payeeNote?: string | null
  // 記録ページのリンク（共有中のときだけ）。幹事は onRecordChange で始める・止める。
  recordUrl?: string | null
  onRecordChange?: (enabled: boolean) => Promise<void>
  // 店に払った人が複数いるときだけ渡す。
  payers?: { name: string; amount: number }[]
}

function safeFileName(value: string) {
  return value.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, "-").slice(0, 60) || "warimeshi"
}

function yen(amount: number) {
  return `¥${amount.toLocaleString("ja-JP")}`
}

export function SettlementShareButton({
  bill,
  tableName,
  eventDate,
  perPerson,
  entries,
  totalAmount,
  payerName,
  adjustmentSummary,
  memberSummaries = [],
  breakdowns = [],
  payeeNote = null,
  recordUrl = null,
  onRecordChange,
  payers,
}: SettlementShareButtonProps) {
  const [recordBusy, setRecordBusy] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [isCopied, setIsCopied] = useState(false)
  const [isImageSharing, setIsImageSharing] = useState(false)
  const imageRef = useRef<HTMLDivElement | null>(null)

  if (entries.length === 0 && memberSummaries.length === 0) return null

  const eventDateLabel = formatEventDate(eventDate)
  const text = formatSettlement(tableName, perPerson, entries, {
    bill,
    totalAmount,
    eventDate,
    payerName,
    adjustmentSummary,
    memberSummaries,
    breakdowns,
    payeeNote,
    recordUrl,
    payers,
  })
  // LINE には短い文面を送る。内訳は記録ページのリンクで見てもらう。
  const summary = formatSettlementSummary(tableName, { totalAmount, eventDate, payerName, adjustmentSummary, memberSummaries, payeeNote, recordUrl, payers, entries })
  const lineUrl = `https://line.me/R/share?text=${encodeURIComponent(summary)}`
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function"
  const payee = payeeNoteParts(payeeNote)

  const copyText = async () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      return
    }

    const textarea = document.createElement("textarea")
    textarea.value = text
    textarea.style.position = "fixed"
    textarea.style.left = "-9999px"
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand("copy")
    document.body.removeChild(textarea)
    if (!copied) throw new Error("Copy rejected")
  }

  const handleShare = async () => {
    if (canNativeShare) {
      try {
        await navigator.share({ text })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return
      }
    }
    try {
      await copyText()
      toast.success("内訳をコピーしました。送りたいアプリに貼り付けてください")
    } catch {
      toast.error("共有に失敗しました")
    }
  }

  const toggleRecord = async (enabled: boolean) => {
    if (!onRecordChange || recordBusy) return
    setRecordBusy(true)
    try { await onRecordChange(enabled) } finally { setRecordBusy(false) }
  }

  const copyLink = async () => {
    if (!recordUrl) return
    try {
      await navigator.clipboard.writeText(recordUrl)
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2000)
      toast.success("記録のリンクをコピーしました")
    } catch { toast.error("コピーできませんでした。表示されたリンクを選択してコピーしてください") }
  }

  const handleCopy = async () => {
    try {
      await copyText()
      setIsCopied(true)
      toast.success("割り勘結果をコピーしました")
      setTimeout(() => setIsCopied(false), 2000)
    } catch {
      toast.error("コピーに失敗しました")
    }
  }

  const handleImageShare = async () => {
    if (!imageRef.current || isImageSharing) return
    setIsImageSharing(true)

    try {
      const canvas = await html2canvas(imageRef.current, {
        scale: 2,
        backgroundColor: "#FAFAF7",
        logging: false,
        useCORS: true,
      })

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
      if (!blob) throw new Error("画像の生成に失敗しました")

      const file = new File([blob], `${safeFileName(tableName)}-warikan.png`, { type: "image/png" })
      const shareData = { files: [file], text }

      if (
        typeof navigator !== "undefined" &&
        navigator.share &&
        typeof navigator.canShare === "function" &&
        navigator.canShare(shareData)
      ) {
        await navigator.share(shareData)
        return
      }

      const copied = await copyText().then(() => true, () => false)

      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = file.name
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      toast.success("画像のダウンロードを開始しました")
      if (copied) toast.success("テキストをコピーしました")
      else toast.error("テキストのコピーはできませんでした")
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return
      console.error("Failed to share settlement image", error)
      toast.error("画像共有に失敗しました")
    } finally {
      setIsImageSharing(false)
    }
  }

  return (
    <>
      <section aria-label="共有" className="space-y-3 border-t border-[var(--wm-line)] pt-3">
        {payee.length > 0 && (
          <div className="rounded-[12px] border border-[var(--wm-line)] bg-card px-3.5 py-2.5">
            <div className="text-[12px] font-semibold text-[var(--wm-ink-3)]">受け取り先</div>
            <p className="mt-0.5 whitespace-pre-wrap break-all text-[14px]">
              {payee.map((part, i) => part.href
                ? <a key={i} href={part.href} rel="noopener noreferrer" target="_blank" className="font-medium underline underline-offset-4">{part.text}</a>
                : <span key={i}>{part.text}</span>)}
            </p>
          </div>
        )}
        <Button asChild className="min-h-12 w-full text-[15px]">
          <a href={lineUrl} target="_blank" rel="noopener noreferrer">LINE で送る</a>
        </Button>
        <div className={`grid gap-2 ${canNativeShare ? "grid-cols-3" : "grid-cols-2"}`}>
          {canNativeShare && (
            <Button type="button" variant="outline" className="min-h-11 gap-1.5 bg-card px-2 text-[12.5px]" onClick={handleShare}>
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              ほかのアプリ
            </Button>
          )}
          <Button type="button" variant="outline" className="min-h-11 gap-1.5 bg-card px-2 text-[12.5px]" onClick={handleCopy}>
            {isCopied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            内訳をコピー
          </Button>
          <Button type="button" variant="outline" className="min-h-11 gap-1.5 bg-card px-2 text-[12.5px]" onClick={handleImageShare} disabled={isImageSharing}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            画像で保存
          </Button>
        </div>
        {(onRecordChange || recordUrl) && (
          <div className="space-y-2 rounded-[12px] border border-[var(--wm-line)] bg-card px-3.5 py-3">
            {onRecordChange ? (
              <label className="flex min-h-11 items-center justify-between gap-3 text-[13.5px] font-medium">
                あとから見返せるリンクを付ける
                <Switch checked={!!recordUrl} disabled={recordBusy} onCheckedChange={toggleRecord} />
              </label>
            ) : <div className="text-[13.5px] font-medium">あとから見返せるリンク</div>}
            {recordUrl ? (
              <>
                <div className="flex items-center gap-2">
                  <input readOnly value={recordUrl} aria-label="記録のリンク" onFocus={(e) => e.currentTarget.select()} className="h-11 min-w-0 flex-1 rounded-md border border-[var(--wm-line-strong)] bg-background px-2.5 text-[12px]" />
                  <Button type="button" variant="outline" size="icon" className="size-11 shrink-0 bg-card" onClick={copyLink} aria-label="記録のリンクをコピー">
                    {linkCopied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                  </Button>
                  <Button asChild variant="outline" size="icon" className="size-11 shrink-0 bg-card">
                    <a href={recordUrl} target="_blank" rel="noopener noreferrer" aria-label="記録のページを開く"><ExternalLink className="h-4 w-4" aria-hidden="true" /></a>
                  </Button>
                </div>
                <p className="text-[12px] leading-relaxed text-[var(--wm-ink-3)]">このリンクを知っている人は、ログインなしで注文の内訳と各自の金額{payee.length > 0 ? "、受け取り先" : ""}を見られます。{onRecordChange ? "スイッチを切ると、リンクは開けなくなります。" : ""}</p>
              </>
            ) : (
              <p className="text-[12px] leading-relaxed text-[var(--wm-ink-3)]">付けると、LINE で送る文面にリンクが入ります。リンクを知っている人は、ログインなしで注文の内訳と各自の金額を見られます。</p>
            )}
          </div>
        )}
      </section>

      <div className="pointer-events-none fixed left-[-10000px] top-0" aria-hidden="true">
        <div
          ref={imageRef}
          style={{
            width: 720,
            background: "#FAFAF7",
            color: "#1A1A1A",
            padding: 28,
            fontFamily: '"Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif',
          }}
        >
          <div style={{ borderRadius: 18, background: "#FFFFFF", border: "1px solid #E7E5DF", overflow: "hidden" }}>
            <div style={{ background: "#1A1A1A", color: "#FFFFFF", padding: 24 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {/* Raw img is required by html2canvas when exporting the off-screen receipt. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/icon-light-32x32.png"
                    alt=""
                    width={32}
                    height={32}
                    style={{ width: 32, height: 32, borderRadius: 8, background: "#FFFFFF" }}
                  />
                  <div>
                    <div style={{ fontSize: 13, opacity: 0.72 }}>warimeshi</div>
                    <div style={{ marginTop: 2, fontSize: 16, fontWeight: 700 }}>割り勘結果</div>
                  </div>
                </div>
                {eventDateLabel && (
                  <div style={{ fontSize: 13, fontWeight: 700, opacity: 0.86, textAlign: "right" }}>{eventDateLabel}</div>
                )}
              </div>
              <div style={{ marginTop: 18, fontSize: 28, fontWeight: 700, lineHeight: 1.25 }}>{tableName}</div>
              <div style={{ marginTop: 16, display: "grid", gridTemplateColumns: payerName ? "1fr 1fr" : "1fr", gap: 12 }}>
                <div style={{ borderRadius: 12, background: "rgba(255,255,255,0.1)", padding: 12 }}>
                  <div style={{ fontSize: 12, opacity: 0.62 }}>合計</div>
                  <div style={{ marginTop: 4, fontSize: 24, fontWeight: 700 }}>{yen(totalAmount ?? 0)}</div>
                  {bill && <div style={{ marginTop: 12, color: "#303238", backgroundColor: "#FFFBF5", padding: 12 }}><BillBreakdown bill={bill} /></div>}
                </div>
                {payerName && (
                  <div style={{ borderRadius: 12, background: "rgba(255,255,255,0.1)", padding: 12 }}>
                    <div style={{ fontSize: 12, opacity: 0.62 }}>会計する人</div>
                    <div style={{ marginTop: 4, fontSize: 18, fontWeight: 700 }}>{payerName}</div>
                  </div>
                )}
              </div>
            </div>

            <div style={{ padding: 24 }}>
              <div style={{ border: "1px solid #E7E5DF", borderRadius: 14, overflow: "hidden" }}>
                <div style={{ background: "#F2F1EC", padding: "9px 12px", fontSize: 15, fontWeight: 700 }}>各自の金額</div>
                <div style={{ padding: "0 12px" }}>
                  {memberSummaries.map((member, index) => (
                    <div
                      key={`${member.memberName}-${index}`}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 150px",
                        alignItems: "center",
                        gap: 12,
                        borderBottom: index === memberSummaries.length - 1 ? "0" : "1px dashed #D6D2C8",
                        padding: "12px 0",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <span
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 999,
                            background: member.color || "#D9D6CE",
                            border: "1px solid rgba(0,0,0,0.08)",
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" }}>
                          {member.memberName}
                          {member.isPayer ? "（会計する人）" : ""}
                        </span>
                      </div>
                      <div style={{ fontSize: 18, fontWeight: 800, textAlign: "right" }}>{yen(member.amount)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {entries.length > 0 && (
                <div style={{ marginTop: 18, border: "1px solid #E7E5DF", borderRadius: 14, overflow: "hidden" }}>
                  <div style={{ background: "#F2F1EC", padding: "9px 12px", fontSize: 15, fontWeight: 700 }}>支払い</div>
                  <div style={{ padding: "0 12px" }}>
                    {entries.map((entry, index) => (
                      <div
                        key={`${entry.memberName}-${index}`}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 120px",
                          alignItems: "center",
                          gap: 12,
                          borderBottom: index === entries.length - 1 ? "0" : "1px dashed #D6D2C8",
                          padding: "11px 0",
                          fontSize: 13,
                        }}
                      >
                        <span style={{ overflowWrap: "anywhere" }}>
                          {entry.isPaid ? "支払い済み  " : "未払い  "}
                          {entry.memberName}
                          {payerName ? ` → ${payerName}` : ""}
                        </span>
                        <strong style={{ fontSize: 15, textAlign: "right" }}>{yen(entry.amount)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {adjustmentSummary && (
                <div
                  style={{
                    marginTop: 18,
                    borderRadius: 12,
                    border: "1px dashed #D89380",
                    background: "#FFF4F0",
                    color: "#A93E2A",
                    padding: 12,
                    fontSize: 13,
                    fontWeight: 700,
                    lineHeight: 1.55,
                  }}
                >
                  {adjustmentSummary}
                </div>
              )}

              {payeeNote?.trim() && (
                <div style={{ marginTop: 16, border: "1px solid #E7E5DF", borderRadius: 12, padding: "10px 12px" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#6B635C" }}>受け取り先</div>
                  <div style={{ marginTop: 4, fontSize: 15, wordBreak: "break-all" }}>{payeeNote.trim()}</div>
                </div>
              )}
              {breakdowns.length > 0 && (
                <div style={{ marginTop: 18, border: "1px solid #E7E5DF", borderRadius: 14, overflow: "hidden" }}>
                  <div style={{ background: "#F2F1EC", padding: "9px 12px", fontSize: 15, fontWeight: 700 }}>{breakdownHeading(bill)}</div>
                  <div style={{ display: "grid", gap: 0 }}>
                    {breakdowns.map((member, memberIndex) => (
                      <div
                        key={`${member.memberName}-${memberIndex}`}
                        style={{
                          borderBottom: memberIndex === breakdowns.length - 1 ? "0" : "1px solid #E7E5DF",
                          padding: "0 12px 8px",
                        }}
                      >
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 130px",
                            alignItems: "center",
                            gap: 12,
                            padding: "11px 0 8px",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                            <span
                              style={{
                                width: 12,
                                height: 12,
                                borderRadius: 999,
                                background: member.color || "#D9D6CE",
                                border: "1px solid rgba(0,0,0,0.08)",
                                flexShrink: 0,
                              }}
                            />
                            <span style={{ fontSize: 14, fontWeight: 800, overflowWrap: "anywhere" }}>{member.memberName}</span>
                          </div>
                          <strong style={{ fontSize: 15, textAlign: "right" }}>{yen(member.totalAmount)}</strong>
                        </div>
                        {member.items.length === 0 ? (
                          <div style={{ color: "#9A9892", fontSize: 12, padding: "2px 0 6px 20px" }}>注文なし</div>
                        ) : (
                          <div style={{ borderTop: "1px dashed #D6D2C8" }}>
                            {member.items.map((item, index) => (
                              <div
                                key={`${member.memberName}-${item.itemName}-${index}`}
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "1fr 110px",
                                  gap: 10,
                                  borderBottom: index === member.items.length - 1 ? "0" : "1px dashed #D6D2C8",
                                  padding: "8px 0 8px 20px",
                                  fontSize: 12,
                                }}
                              >
                                <span style={{ overflowWrap: "anywhere" }}>
                                  {item.itemName}
                                  {item.quantity > 1 ? ` x${item.quantity}` : ""}
                                </span>
                                <strong style={{ textAlign: "right" }}>{yen(item.amount)}</strong>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ marginTop: 16, color: "#9A9892", fontSize: 11, textAlign: "right" }}>warimeshiで計算しました</div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
