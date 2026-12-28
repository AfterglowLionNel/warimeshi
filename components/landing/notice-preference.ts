import "server-only"
import { createHash } from "node:crypto"
import { cookies } from "next/headers"
import { indexIdentity } from "@/lib/services/table-index"

/** 案内を閉じたかを入れる Cookie。同じ端末でも、ゲストとアカウントごとに分ける。 */
export async function noticePreference(kind: "ai" | "line") {
  const { accountId } = await indexIdentity()
  const key = accountId
    ? createHash("sha256").update(`${kind}-notice:${accountId}`).digest("hex").slice(0, 16)
    : "guest"
  const preference = `wm_hide_${kind}_${key}`
  const hidden = (await cookies()).get(preference)?.value === "1"
  return { accountId, preference, hidden }
}
