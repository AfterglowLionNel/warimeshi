"use server"

import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { resolveDbUserId } from "@/lib/auth/permissions"
import { lineEnabled } from "@/lib/line/config"
import { checkLinkToken, linkLineToUser } from "@/lib/line/identity"
import { lineAudit } from "@/lib/line/audit"

/** ログイン中の会員に、合い札の LINE の利用者 ID をつなぐ。合い札とログインは、ここでもう一度確かめる。 */
export async function linkLineAccount(formData: FormData) {
  if (!lineEnabled()) redirect("/")
  const token = String(formData.get("t") ?? "")
  const lineUserId = checkLinkToken(token)
  if (!lineUserId) redirect(`/line/link?result=expired`)
  const session = await auth()
  const userId = session?.user?.id ? await resolveDbUserId(session.user.id) : null
  if (!userId) redirect(`/auth/login?redirect=${encodeURIComponent(`/line/link?t=${token}`)}`)
  const result = await linkLineToUser(userId, lineUserId)
  await lineAudit(userId, "link", result.ok ? "ok" : result.reason)
  redirect(`/line/link?result=${result.ok ? "linked" : result.reason}`)
}
