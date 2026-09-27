import "server-only"
import sharp from "sharp"
import type { MenuImage } from "./types"

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024
export const MAX_UPLOAD_BYTES = 17 * 1024 * 1024

export async function readUploadJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > MAX_UPLOAD_BYTES) throw new Error("画像の容量が大きすぎます。")
  const reader = request.body?.getReader()
  if (!reader) throw new Error("画像を選択してください。")
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > MAX_UPLOAD_BYTES) { await reader.cancel(); throw new Error("画像の容量が大きすぎます。") }
      chunks.push(value)
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"))
  } finally { reader.releaseLock() }
}

export async function validateMenuImages(images: MenuImage[]): Promise<MenuImage[]> {
  return Promise.all(images.map(async image => {
    if (image.dataBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.dataBase64)) throw new Error("画像を読み込めません。JPEG・PNG・WebPを選んでください。")
    const bytes = Buffer.from(image.dataBase64, "base64")
    if (bytes.length > MAX_IMAGE_BYTES) throw new Error("画像は1枚4MB以下にしてください。")
    const source = sharp(bytes, { limitInputPixels: 24_000_000, animated: false, failOn: "warning" })
    const metadata = await source.metadata()
    const expected = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" }[image.mimeType]
    if (metadata.format !== expected || (metadata.pages ?? 1) !== 1) throw new Error("画像形式が正しくありません。静止画像を選んでください。")
    const normalized = await source.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer()
    return { mimeType: "image/jpeg", dataBase64: normalized.toString("base64") }
  }))
}
