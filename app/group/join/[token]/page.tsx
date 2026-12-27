import { redirect } from "next/navigation"
import { eq, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { tables, tableMembers, users } from "@/lib/db/schema"
import { requestUserId } from "@/lib/auth/request-user"
import { privatePage } from "@/lib/page-metadata"
import { JoinTablePageClient } from "@/components/group/join-table-page-client"

export const metadata = privatePage("テーブルに参加")

export default async function JoinTablePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const [table] = await db
    .select({
      id: tables.id,
      name: tables.name,
      eventDate: tables.eventDate,
      owner: tables.ownerUserId,
      archived: tables.isArchived,
      locked: tables.isLocked,
      autoLock: tables.autoLockAt,
      expires: tables.inviteTokenExpiresAt,
      protected: sql<boolean>`${tables.invitePassword} is not null`,
    })
    .from(tables)
    .where(eq(tables.inviteToken, token))
    .limit(1)
  if (!table) return <JoinTablePageClient error="invalid_invite" />

  const id = await requestUserId()
  const [group] = await db
    .select({
      count: sql<number>`count(*)::int`,
      ownerName: sql<
        string | null
      >`max(${tableMembers.displayName}) filter (where ${tableMembers.isMaster})`,
      joined: sql<boolean>`coalesce(bool_or(${tableMembers.userId} = ${id}), false)`,
    })
    .from(tableMembers)
    .where(eq(tableMembers.tableId, table.id))
  // Lock and expiry restrict new participation only. The destination rechecks membership.
  if (id && group.joined && (!table.archived || table.owner === id))
    redirect(`/group/table/${encodeURIComponent(token)}`)
  if (table.archived) return <JoinTablePageClient error="invalid_invite" />
  const now = new Date()
  if (table.expires && table.expires <= now) return <JoinTablePageClient error="invite_expired" />
  if (table.locked || (table.autoLock && table.autoLock <= now))
    return <JoinTablePageClient error="locked" />

  const [profile] = id
    ? await db
        .select({ nickname: users.nickname, guest: users.isGuestUser })
        .from(users)
        .where(eq(users.id, id))
        .limit(1)
    : []
  return (
    <JoinTablePageClient
      key={token}
      invite={{
        id: table.id,
        name: table.name,
        date: table.eventDate.toISOString().slice(0, 10),
        token,
        requiresPassword: table.protected,
        count: group.count,
        ownerName: group.ownerName,
      }}
      profile={profile}
    />
  )
}
