import "server-only"
import { cache } from "react"
import { cookies } from "next/headers"
import { and, eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { resolveUserIdFromGuestToken } from "@/lib/auth/permissions"
import { db } from "@/lib/db"
import { tableMembers, users } from "@/lib/db/schema"
import { getTableSummaries } from "./tables"
import { getSettlement } from "./settlement"
import { myPayment, type PaymentLine } from "@/lib/utils/my-payment"

// cache() is scoped to the current render. Never share private results across requests.
export const indexIdentity = cache(async () => {
  const session = await auth()
  const guestCookie = (await cookies()).get("wm_guest_token")?.value
  return { accountId: session?.user?.id, guestCookie }
})

export async function loadTableIndex(latestOpenOnly = false) {
  const { accountId, guestCookie } = await indexIdentity()
  const empty = { user: null, tables: [] }
  try {
    const id = accountId ?? (guestCookie && (await resolveUserIdFromGuestToken(guestCookie)))
    if (!id) return { ...empty, status: "public" as const }
    const [user] = await db
      .select({
        id: users.id,
        isGuest: users.isGuestUser,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1)
    if (!user) return { ...empty, status: "missing" as const }
    return { status: "ready" as const, user, tables: await getTableSummaries(id, latestOpenOnly) }
  } catch (error) {
    console.error("table-index", { type: error instanceof Error ? error.name : "UnknownError" })
    return { ...empty, status: "failed" as const }
  }
}

export type TableIndex = Awaited<ReturnType<typeof loadTableIndex>>

/** Only display a saved, current settlement. A failed lookup must never imply that a transfer is due. */
export async function getMyLatestPayment(userId: string, tableId: string) {
  try {
    const [member] = await db
      .select({ id: tableMembers.id, name: tableMembers.displayName })
      .from(tableMembers)
      .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
      .limit(1)
    if (!member) return null
    const response = await getSettlement(userId, tableId)
    if (!response.ok) return null
    const saved = (await response.json()) as {
      needsRecalculation: boolean
      payerId?: string
      data: PaymentLine[]
    }
    if (!saved.payerId || saved.needsRecalculation) return null
    return { name: member.name, ...myPayment(saved.data, member.id) }
  } catch (error) {
    console.error("home-payment", { type: error instanceof Error ? error.name : "UnknownError" })
    return null
  }
}
