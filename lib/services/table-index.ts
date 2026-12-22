import "server-only"
import { cache } from "react"
import { cookies } from "next/headers"
import { eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { resolveUserIdFromGuestToken } from "@/lib/auth/permissions"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { getTableSummaries } from "./tables"

// cache() is scoped to the current render. Never share private results across requests.
export const indexIdentity = cache(async () => {
  const session = await auth()
  const guestCookie = (await cookies()).get("wm_guest_token")?.value
  return { accountId: session?.user?.id, guestCookie }
})

export async function loadTableIndex(latestOnly = false) {
  const { accountId, guestCookie } = await indexIdentity()
  const empty = { user: null, tables: [] }
  try {
    const id = accountId ?? (guestCookie && await resolveUserIdFromGuestToken(guestCookie))
    if (!id) return { ...empty, status: "public" as const }
    const [user] = await db.select({
      id: users.id, nickname: users.nickname, email: users.email, isGuest: users.isGuestUser,
    }).from(users).where(eq(users.id, id)).limit(1)
    if (!user) return { ...empty, status: "missing" as const }
    return { status: "ready" as const, user, tables: await getTableSummaries(id, latestOnly) }
  } catch (error) {
    console.error("table-index", { type: error instanceof Error ? error.name : "UnknownError" })
    return { ...empty, status: "failed" as const }
  }
}

export type TableIndex = Awaited<ReturnType<typeof loadTableIndex>>
