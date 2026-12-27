import { TableDetailClient } from "./table-detail-client"
import type { TableView } from "@/lib/services/table-view"

export function TableDetailPageClient({
  initial,
  password,
}: {
  initial: TableView
  password: string | null
}) {
  const { table, memberId } = initial
  // Remount after loss of ownership or archival so no privileged dialog or draft can stay open.
  const key = [table.id, table.owner_user_id, memberId, table.is_archived].join("/")
  return <TableDetailClient key={key} initial={initial} password={password} />
}
