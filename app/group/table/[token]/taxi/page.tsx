import { privatePage } from "@/lib/page-metadata"
import { redirect } from "next/navigation"
import { requestUserId } from "@/lib/auth/request-user"
import { db } from "@/lib/db"
import { tables, tableMembers } from "@/lib/db/schema"
import { eq, and } from "drizzle-orm"
import { TaxiCalculator } from "@/components/taxi/taxi-calculator"
import { ArchivedTableNotice } from "@/components/group/archived-table-notice"

export const metadata = privatePage("テーブルのタクシー割り勘")

export default async function TableTaxiPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params

  // Get table by invite token
  const [table] = await db
    .select({
      id: tables.id,
      name: tables.name,
      isArchived: tables.isArchived,
      ownerUserId: tables.ownerUserId,
    })
    .from(tables)
    .where(eq(tables.inviteToken, token))
    .limit(1)

  if (!table) {
    redirect("/group?error=table_not_found")
  }

  const userId = await requestUserId()
  if (!userId) redirect(`/group/join/${token}`)
  if (table.isArchived && table.ownerUserId !== userId) return <ArchivedTableNotice />

  // Check if user is a member
  const [membership] = await db
    .select({ id: tableMembers.id })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, table.id), eq(tableMembers.userId, userId)))
    .limit(1)

  if (!membership) {
    redirect(`/group/join/${token}`)
  }

  return (
    <TaxiCalculator
      key={table.id}
      table={{
        id: table.id,
        name: table.name,
        href: `/group/table/${token}`,
        archived: table.isArchived,
      }}
    />
  )
}
