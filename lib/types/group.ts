export interface User {
  id: string
  firebase_uid: string
  email: string | null
  nickname: string | null
  is_admin: boolean
  created_at: string
  updated_at: string
}

// Client Component に渡す最小限のユーザ情報。
// is_admin / created_at / updated_at など UI で不要な属性は含めない。
export interface UserSummary {
  id: string
  email: string | null
  nickname: string | null
}

export interface Table {
  billing_settings?: import("@/lib/utils/billing").StoredBillingSettings | null
  billing_version?: number
  id: string
  owner_user_id: string | null
  name: string
  event_date: string
  invite_token: string
  invite_password: string | null
  is_archived: boolean
  archived_at: string | null
  is_locked: boolean
  auto_lock_at: string | null
  created_at: string
  updated_at: string
}

export interface TableMember {
  id: string
  table_id: string
  user_id: string | null
  display_name: string
  is_master: boolean
  is_guest: boolean
  added_by_user_id: string | null
  joined_at: string
  user?: User
}

export interface Order {
  menu_item_id?: string | null
  source_unit_price?: number | null
  source_quantity?: number | null
  id: string
  table_id: string
  created_by_user_id: string | null
  member_id: string
  item_name: string | null
  unit_price: number
  quantity: number
  line_total: number
  is_shared: boolean
  shared_group_id: string | null
  deleted_at: string | null
  created_at: string
  updated_at: string
  member?: TableMember
}

export interface TableWithMembers extends Table {
  members: TableMember[]
  member_count?: number
}
