import type { RefObject } from "react"

export async function copyText(text: string) {
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(text)
    return
  }

  // https でないページや古いブラウザーには navigator.clipboard がない。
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

/** 明細を PNG にする。html2canvas を読み込むあいだに画面が閉じたら null を返す。 */
export async function drawReceipt(receipt: RefObject<HTMLElement | null>, tableName: string) {
  const { default: html2canvas } = await import("html2canvas")
  if (!receipt.current) return null
  const canvas = await html2canvas(receipt.current, {
    scale: 2,
    backgroundColor: "#FAFAF7",
    logging: false,
    useCORS: true,
  })
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"))
  if (!blob) throw new Error("画像の生成に失敗しました")
  return new File([blob], `${safeFileName(tableName)}-warikan.png`, { type: "image/png" })
}

/** 端末の共有画面に画像を渡す。渡せない端末では何もせず false を返す。 */
export async function shareImage(file: File, text: string) {
  const shareData = { files: [file], text }
  if (!navigator.share || typeof navigator.canShare !== "function") return false
  if (!navigator.canShare(shareData)) return false
  await navigator.share(shareData)
  return true
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement("a")
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/** 共有の画面を利用者が閉じたときの例外。失敗として知らせない。 */
export function isShareCancelled(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError"
}

function safeFileName(value: string) {
  return (
    value
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\s+/g, "-")
      .slice(0, 60) || "warimeshi"
  )
}
