"use server"

import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { resolveDbUserId } from "@/lib/auth/permissions"
import { lineEnabled } from "@/lib/line/config"
import { checkLinkToken, linkLineToUser, mergeLineAccountInto } from "@/lib/line/identity"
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
  // LINE が別の会員につながっているときは、まとめるかを確かめる画面へ進む。
  if (!result.ok && result.reason === "other_account") redirect(`/line/link?t=${encodeURIComponent(token)}&step=merge`)
  redirect(`/line/link?result=${result.ok ? "linked" : result.reason}`)
}

/** LINE がつながっている別の会員を、ログイン中の会員にまとめる。 */
export async function mergeLineAccount(formData: FormData) {
  if (!lineEnabled()) redirect("/")
  const token = String(formData.get("t") ?? "")
  const lineUserId = checkLinkToken(token)
  if (!lineUserId) redirect(`/line/link?result=expired`)
  const session = await auth()
  const userId = session?.user?.id ? await resolveDbUserId(session.user.id) : null
  if (!userId) redirect(`/auth/login?redirect=${encodeURIComponent(`/line/link?t=${token}&step=merge`)}`)
  const result = await mergeLineAccountInto(userId, lineUserId)
  await lineAudit(userId, "merge", result.ok ? "ok" : result.reason)
  if (result.ok) redirect(`/line/link?result=${result.recalculationRequired.length ? "merged_recalc" : "merged"}`)
  redirect(`/line/link?result=${result.reason === "not_linked_elsewhere" ? "linked" : result.reason}`)
}
