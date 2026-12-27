import { redirect } from "next/navigation"
import { privatePage } from "@/lib/page-metadata"
import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { cookies } from "next/headers"
import { getUserByGuestToken } from "@/lib/auth/permissions"
import { tableMembers, users } from "@/lib/db/schema"
import { count, eq } from "drizzle-orm"
import { SettingsForm } from "@/components/settings/settings-form"

export const metadata = privatePage("設定")

export default async function SettingsPage() {
  const session = await auth()

  if (!session?.user?.id) {
    redirect("/auth/login?redirect=/settings")
  }

  const [dbUser] = await db.select().from(users).where(eq(users.id, session.user.id)).limit(1)

  if (!dbUser) {
    redirect("/auth/error?error=user_not_found")
  }

  const token = (await cookies()).get("wm_guest_token")?.value
  const guest = token ? await getUserByGuestToken(token) : null
  const [membership] = guest
    ? await db
        .select({ count: count() })
        .from(tableMembers)
        .where(eq(tableMembers.userId, guest.id))
    : []
  const source =
    guest && membership?.count
      ? {
          id: guest.id,
          name: guest.nickname || "ゲスト",
          count: membership.count,
        }
      : null

  const userForComponent = {
    id: dbUser.id,
    firebase_uid: dbUser.id,
    email: dbUser.email,
    nickname: dbUser.nickname,
    is_admin: dbUser.isAdmin,
    created_at: dbUser.createdAt.toISOString(),
    updated_at: dbUser.updatedAt.toISOString(),
  }

  return <SettingsForm user={userForComponent} guest={source} />
}
