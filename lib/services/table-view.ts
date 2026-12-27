import "server-only"
import { and, asc, desc, eq, isNull } from "drizzle-orm"
import { tableRead } from "@/lib/db/table-read"
import { orders, tables, tableMembers, users } from "@/lib/db/schema"
import { decryptInvitePassword, isEncryptedInvitePassword } from "@/lib/crypto/invite-password"
import type { Order, Table, TableMember } from "@/lib/types/group"

export interface TableView {
  table: Omit<Table, "invite_password"> & {
    invite_token_expires_at: string | null
    has_invite_password: boolean
    payee_note: string | null
    record_token: string | null
  }
  members: TableMember[]
  orders: Order[]
  memberId: string
  guest: boolean
}

type Lookup = { token: string } | { id: string }
type Result =
  | { status: "missing" | "denied" | "archived" }
  | { status: "ok"; view: TableView; password: string | null }

function ownerPassword(value: string | null) {
  if (!value || value.startsWith("$2")) return null
  return isEncryptedInvitePassword(value) ? decryptInvitePassword(value) : value
}

// Read one consistent snapshot for the first render and subsequent event refreshes.
// Keep the invitation password out of the refresh DTO, including for the owner.
export async function readTableView(userId: string, lookup: Lookup): Promise<Result> {
  return tableRead(async (tx): Promise<Result> => {
    const [table] = await tx
      .select()
      .from(tables)
      .where("token" in lookup ? eq(tables.inviteToken, lookup.token) : eq(tables.id, lookup.id))
      .limit(1)
    if (!table) return { status: "missing" }
    const [self] = await tx
      .select({ id: tableMembers.id, guest: users.isGuestUser })
      .from(tableMembers)
      .innerJoin(users, eq(users.id, tableMembers.userId))
      .where(and(eq(tableMembers.tableId, table.id), eq(tableMembers.userId, userId)))
      .limit(1)
    if (!self) return { status: "denied" }
    const owner = userId === table.ownerUserId
    if (table.isArchived && !owner) return { status: "archived" }

    const people = await tx
      .select()
      .from(tableMembers)
      .where(eq(tableMembers.tableId, table.id))
      .orderBy(asc(tableMembers.joinedAt), asc(tableMembers.id))
    const rows = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.tableId, table.id), isNull(orders.deletedAt)))
      .orderBy(desc(orders.createdAt), asc(orders.id))

    return {
      status: "ok",
      password: owner && "token" in lookup ? ownerPassword(table.invitePassword) : null,
      view: {
        guest: self.guest,
        memberId: self.id,
        table: {
          id: table.id,
          owner_user_id: table.ownerUserId,
          name: table.name,
          billing_settings: table.billingSettings,
          billing_version: table.billingVersion,
          event_date: table.eventDate.toISOString().slice(0, 10),
          invite_token: table.inviteToken,
          invite_token_expires_at: table.inviteTokenExpiresAt?.toISOString() ?? null,
          has_invite_password: !!table.invitePassword,
          is_archived: table.isArchived,
          archived_at: table.archivedAt?.toISOString() ?? null,
          is_locked: table.isLocked,
          auto_lock_at: table.autoLockAt?.toISOString() ?? null,
          payee_note: table.payeeNote,
          record_token: table.recordToken,
          created_at: table.createdAt.toISOString(),
          updated_at: table.updatedAt.toISOString(),
        },
        members: people.map(member => ({
          id: member.id,
          table_id: member.tableId,
          user_id: member.userId,
          display_name: member.displayName,
          is_master: member.isMaster,
          is_guest: member.isGuest,
          added_by_user_id: member.addedByUserId,
          joined_at: member.joinedAt.toISOString(),
        })),
        orders: rows.map(row => ({
          id: row.id,
          table_id: row.tableId,
          member_id: row.memberId,
          created_by_user_id: row.createdByUserId,
          item_name: row.itemName,
          unit_price: row.unitPrice,
          quantity: row.quantity,
          line_total: row.lineTotal,
          source_unit_price: row.sourceUnitPrice,
          source_quantity: row.sourceQuantity,
          menu_item_id: row.menuItemId,
          is_shared: row.isShared,
          shared_group_id: row.sharedGroupId,
          deleted_at: null,
          created_at: row.createdAt.toISOString(),
          updated_at: row.updatedAt.toISOString(),
        })),
      },
    }
  })
}
