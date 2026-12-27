import { createHmac, timingSafeEqual } from "node:crypto"

/** Webhook の本文（受け取ったままの文字列）と x-line-signature を、チャネルシークレットで照合する。 */
export function verifyLineSignature(body: string, signature: string | null, secret: string) {
  if (!signature || !secret) return false
  const expected = createHmac("sha256", secret).update(body, "utf8").digest("base64")
  const a = Buffer.from(signature),
    b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}
