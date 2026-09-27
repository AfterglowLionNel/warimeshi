"use client"
import { getGuestToken } from "@/lib/guest/guest-session"
import type { MenuImage } from "./types"

export function menuHeaders() {
  const token = getGuestToken()
  return { "Content-Type": "application/json", ...(token ? { "X-Guest-Token": token } : {}) }
}

const pending = new Map<string, { fingerprint: string; id: string }>()
export async function operationId(key: string, payload: unknown) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)))
  const fingerprint = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("")
  let previous = pending.get(key)
  try { previous ??= JSON.parse(sessionStorage.getItem(key) || "null") } catch { /* memory protects retries when storage is unavailable */ }
  const next = previous?.fingerprint === fingerprint ? previous : { fingerprint, id: crypto.randomUUID() }
  pending.set(key, next)
  try { sessionStorage.setItem(key, JSON.stringify(next)) } catch { /* optional persistence */ }
  return next.id
}

export function finishOperation(key: string) {
  pending.delete(key)
  try { sessionStorage.removeItem(key) } catch { /* optional persistence */ }
}

export async function prepareMenuImages(files: File[]): Promise<MenuImage[]> {
  if (!files.length || files.length > 3) throw new Error("画像は1回に3枚まで選んでください。")
  const result: MenuImage[] = []
  for (const file of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 20 * 1024 * 1024) throw new Error("JPEG・PNG・WebPの画像を選んでください。元画像は1枚20MBまでです。")
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
    try {
      if (bitmap.width * bitmap.height > 60_000_000) throw new Error("画像が大きすぎます。サイズを小さくして選び直してください。")
      const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement("canvas")
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext("2d")
      if (!context) throw new Error("画像を準備できません。このブラウザーでは商品を手入力してください。")
      context.fillStyle = "white"
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const dataBase64 = canvas.toDataURL("image/jpeg", 0.9).split(",")[1]
      if (dataBase64.length > 5_500_000) throw new Error("画像の容量が大きすぎます。画像を小さくして選び直してください。")
      result.push({ mimeType: "image/jpeg", dataBase64 })
    } finally { bitmap.close() }
  }
  return result
}
