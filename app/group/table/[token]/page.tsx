import { redirect } from "next/navigation"
import { requestUserId } from "@/lib/auth/request-user"
import { readTableView } from "@/lib/services/table-view"
import { privatePage } from "@/lib/page-metadata"
import { ArchivedTableNotice } from "@/components/group/archived-table-notice"
import { TableDetailPageClient } from "@/components/group/table-detail-page-client"

export const metadata = privatePage("注文とお会計")

export default async function TableDetailPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const invitation = "/group/join/" + encodeURIComponent(token)
  const id = await requestUserId()
  if (!id) redirect(invitation)
  const result = await readTableView(id, { token })
  if (result.status === "missing") redirect("/group?error=table_not_found")
  if (result.status === "archived") return <ArchivedTableNotice />
  if (result.status !== "ok") redirect(invitation)
  return <TableDetailPageClient initial={result.view} password={result.password} />
}
