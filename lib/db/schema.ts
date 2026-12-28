import {
  pgTable,
  uuid,
  text,
  boolean,
  timestamp,
  integer,
  date,
  jsonb,
  numeric,
  time,
  primaryKey,
  uniqueIndex,
  check,
  index,
} from "drizzle-orm/pg-core"
import { relations, sql } from "drizzle-orm"
import type { AdapterAccountType } from "next-auth/adapters"
import type { StoredBillingSettings } from "@/lib/utils/billing"

// =====================================================
// Auth.js Adapter Tables
// =====================================================

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name"), // Required by Auth.js
  email: text("email").unique(),
  emailVerified: timestamp("email_verified", { mode: "date", withTimezone: true }),
  passwordHash: text("password_hash"),
  nickname: text("nickname"),
  image: text("image"),
  isAdmin: boolean("is_admin").default(false).notNull(),
  isGuestUser: boolean("is_guest_user").default(false).notNull(),
  guestToken: text("guest_token").unique(),
  guestTokenExpiresAt: timestamp("guest_token_expires_at", { mode: "date", withTimezone: true }),
  createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
})

export const accounts = pgTable(
  "accounts",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  account => [primaryKey({ columns: [account.provider, account.providerAccountId] })],
)

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date", withTimezone: true }).notNull(),
})

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date", withTimezone: true }).notNull(),
  },
  vt => [primaryKey({ columns: [vt.identifier, vt.token] })],
)

// =====================================================
// Application Tables
// =====================================================

export const tables = pgTable(
  "tables",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    eventDate: date("event_date", { mode: "date" }).notNull(),
    inviteToken: text("invite_token").notNull().unique(),
    inviteTokenExpiresAt: timestamp("invite_token_expires_at", {
      mode: "date",
      withTimezone: true,
    }),
    invitePassword: text("invite_password"),
    isArchived: boolean("is_archived").default(false).notNull(),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    isLocked: boolean("is_locked").default(false).notNull(),
    autoLockAt: timestamp("auto_lock_at", { mode: "date", withTimezone: true }),
    settlementSettings: jsonb("settlement_settings"),
    billingSettings: jsonb("billing_settings").$type<StoredBillingSettings>(),
    billingVersion: integer("billing_version").default(0).notNull(),
    creationRequestId: uuid("creation_request_id"),
    creationPayloadHash: text("creation_payload_hash"),
    // 受け取り先（PayPay の ID や振込先）。幹事が自由に書く。共有の文面と記録ページに出す。
    payeeNote: text("payee_note"),
    // 会計の記録ページ（/record/<token>）のリンク。null なら共有していない。招待コードとは別にする。
    recordToken: text("record_token").unique(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  },
  table => [
    uniqueIndex("tables_owner_creation_request_unique").on(
      table.ownerUserId,
      table.creationRequestId,
    ),
  ],
)

export const menuItems = pgTable(
  "menu_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tableId: uuid("table_id")
      .notNull()
      .references(() => tables.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    unitPrice: integer("unit_price").notNull(),
    // メニューに書かれた区分（「一品料理」など）。無い商品は画面で「その他」に入れる。
    category: text("category"),
    sortOrder: integer("sort_order").default(0).notNull(),
    version: integer("version").default(1).notNull(),
    deletedAt: timestamp("deleted_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  },
  item => [index("menu_items_table_idx").on(item.tableId)],
)

export const menuRequests = pgTable(
  "menu_requests",
  {
    tableId: uuid("table_id")
      .notNull()
      .references(() => tables.id, { onDelete: "cascade" }),
    requestId: uuid("request_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    payloadHash: text("payload_hash").notNull(),
    itemIds: jsonb("item_ids").$type<string[]>().notNull(),
  },
  request => [primaryKey({ columns: [request.tableId, request.requestId] })],
)

// 廃止したメニュー画像の読み取りの記録。アカウントの統合で持ち主を付け替えるほかは使わない。
// 既存の行を消さないよう、表を落とすマイグレーションはまだ作らない。
export const menuReadings = pgTable(
  "menu_readings",
  {
    id: uuid("id").primaryKey(),
    tableId: uuid("table_id")
      .notNull()
      .references(() => tables.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    payloadHash: text("payload_hash").notNull(),
    status: text("status").notNull(),
    result: jsonb("result"),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  },
  reading => [
    index("menu_readings_user_created_idx").on(reading.userId, reading.createdAt),
    index("menu_readings_table_created_idx").on(reading.tableId, reading.createdAt),
  ],
)

export const tableMembers = pgTable(
  "table_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tableId: uuid("table_id")
      .notNull()
      .references(() => tables.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    isMaster: boolean("is_master").default(false).notNull(),
    isGuest: boolean("is_guest").default(false).notNull(),
    addedByUserId: uuid("added_by_user_id").references(() => users.id, { onDelete: "set null" }),
    joinedAt: timestamp("joined_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  },
  member => [uniqueIndex("table_members_table_user_unique").on(member.tableId, member.userId)],
)

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tableId: uuid("table_id")
      .notNull()
      .references(() => tables.id, { onDelete: "cascade" }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => tableMembers.id, { onDelete: "cascade" }),
    itemName: text("item_name"),
    unitPrice: integer("unit_price").notNull(),
    quantity: integer("quantity").default(1).notNull(),
    lineTotal: integer("line_total").notNull(),
    isShared: boolean("is_shared").default(false).notNull(),
    sharedGroupId: uuid("shared_group_id"),
    menuItemId: uuid("menu_item_id"),
    sourceUnitPrice: integer("source_unit_price"),
    sourceQuantity: integer("source_quantity"),
    deletedAt: timestamp("deleted_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  },
  order => [
    check(
      "orders_money_valid",
      sql`${order.unitPrice} >= 0 AND ${order.quantity} BETWEEN 1 AND 10000 AND ${order.lineTotal} BETWEEN 0 AND 100000000 AND ${order.lineTotal}::bigint = ${order.unitPrice}::bigint * ${order.quantity}::bigint`,
    ),
    // シェアした料理は1人1行。2行あると、シェアする人を変えたときに料理の合計が増える。
    uniqueIndex("orders_shared_group_member_unique")
      .on(order.sharedGroupId, order.memberId)
      .where(sql`${order.sharedGroupId} IS NOT NULL AND ${order.deletedAt} IS NULL`),
  ],
)

export const orderRequests = pgTable(
  "order_requests",
  {
    tableId: uuid("table_id")
      .notNull()
      .references(() => tables.id, { onDelete: "cascade" }),
    requestId: uuid("request_id").notNull(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    payloadHash: text("payload_hash").notNull(),
    orderIds: jsonb("order_ids").$type<string[]>().notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  },
  request => [primaryKey({ columns: [request.tableId, request.requestId] })],
)

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tableId: uuid("table_id")
      .notNull()
      .references(() => tables.id, { onDelete: "cascade" }),
    fromMemberId: uuid("from_member_id")
      .notNull()
      .references(() => tableMembers.id, { onDelete: "cascade" }),
    toMemberId: uuid("to_member_id")
      .notNull()
      .references(() => tableMembers.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    isPaid: boolean("is_paid").default(false).notNull(),
    paidAt: timestamp("paid_at", { mode: "date", withTimezone: true }),
    splitMode: text("split_mode").notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    // 払う人と受け取る人の組は会計ごとに1行。店に払った人が複数いると、1人が複数の人へ送ることがある。
  },
  payment => [
    uniqueIndex("payments_table_from_to_unique").on(
      payment.tableId,
      payment.fromMemberId,
      payment.toMemberId,
    ),
    check(
      "payments_amount_valid",
      sql`${payment.amount} >= 0 AND ${payment.fromMemberId} <> ${payment.toMemberId}`,
    ),
  ],
)

// =====================================================
// AI アプリとの連携（MCP と OAuth）
// トークンと認可コードは SHA-256 のハッシュだけを保存する。
// =====================================================

export const oauthClients = pgTable("oauth_clients", {
  clientId: text("client_id").primaryKey(),
  kind: text("kind").notNull(), // static | cimd | dcr
  name: text("name").notNull(),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  metadataFetchedAt: timestamp("metadata_fetched_at", { mode: "date", withTimezone: true }),
  disabledAt: timestamp("disabled_at", { mode: "date", withTimezone: true }),
})

export const oauthAuthRequests = pgTable("oauth_auth_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  clientId: text("client_id")
    .notNull()
    .references(() => oauthClients.clientId, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  scope: text("scope").notNull(),
  resource: text("resource").notNull(),
  state: text("state"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { mode: "date", withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { mode: "date", withTimezone: true }),
})

export const oauthGrants = pgTable(
  "oauth_grants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    resource: text("resource").notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    lastUsedAt: timestamp("last_used_at", { mode: "date", withTimezone: true }),
    revokedAt: timestamp("revoked_at", { mode: "date", withTimezone: true }),
  },
  grant => [index("oauth_grants_user_idx").on(grant.userId)],
)

export const oauthCodes = pgTable("oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  grantId: uuid("grant_id")
    .notNull()
    .references(() => oauthGrants.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  expiresAt: timestamp("expires_at", { mode: "date", withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { mode: "date", withTimezone: true }),
})

export const oauthTokens = pgTable(
  "oauth_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => oauthGrants.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // access | refresh
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { mode: "date", withTimezone: true }).notNull(),
    replacedAt: timestamp("replaced_at", { mode: "date", withTimezone: true }),
  },
  token => [index("oauth_tokens_grant_idx").on(token.grantId)],
)

// 品名や金額などの内容は書かない。いつ・だれが・どのツールを・どの会計に使ったかだけを残す。
export const mcpAuditLog = pgTable(
  "mcp_audit_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    grantId: uuid("grant_id"),
    clientId: text("client_id"),
    tool: text("tool").notNull(),
    tableId: uuid("table_id"),
    outcome: text("outcome").notNull(),
    affected: jsonb("affected").$type<string[]>(),
  },
  log => [index("mcp_audit_log_created_idx").on(log.createdAt)],
)

// =====================================================
// LINE 公式アカウント（docs/line.md）
// 利用者は accounts（provider = 'line'）で LINE の利用者 ID と結び付ける。
// =====================================================

// 届いた Webhook の出来事。LINE が同じ出来事を送り直しても、1回だけ処理する。
export const lineEvents = pgTable(
  "line_events",
  {
    webhookEventId: text("webhook_event_id").primaryKey(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  },
  event => [index("line_events_created_idx").on(event.createdAt)],
)

// LINE で選んでいる会計。
export const lineUserState = pgTable("line_user_state", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  currentTableId: uuid("current_table_id").references(() => tables.id, { onDelete: "set null" }),
  // 次の2つは、廃止した写真の受け取りで使っていた列。読み書きしない。
  uploadGroupId: text("upload_group_id"),
  uploadUntil: timestamp("upload_until", { mode: "date", withTimezone: true }),
  updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
})

// LINE のグループと、そのグループで使う会計（1つのグループに1つ）。
export const lineGroups = pgTable(
  "line_groups",
  {
    groupId: text("group_id").primaryKey(),
    tableId: uuid("table_id")
      .notNull()
      .references(() => tables.id, { onDelete: "cascade" }),
    linkedByUserId: uuid("linked_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  },
  group => [index("line_groups_table_idx").on(group.tableId)],
)

// 廃止した、LINE のトークでの写真の受け取りに使っていた表。中身は消してあり、読み書きしない。
// 廃止する前の版に戻せるよう、表を落とすマイグレーションはまだ作らない。
export const lineImages = pgTable(
  "line_images",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tableId: uuid("table_id").references(() => tables.id, { onDelete: "set null" }),
    mimeType: text("mime_type").notNull(),
    data: text("data").notNull(), // base64
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { mode: "date", withTimezone: true }).notNull(),
  },
  image => [
    index("line_images_user_idx").on(image.userId, image.createdAt),
    index("line_images_expires_idx").on(image.expiresAt),
  ],
)

export const taxiRecords = pgTable("taxi_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  tableId: uuid("table_id")
    .notNull()
    .references(() => tables.id, { onDelete: "cascade" }),
  createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  vehicleType: text("vehicle_type").notNull(),
  mode: text("mode").notNull(),
  settings: jsonb("settings").notNull(),
  input: jsonb("input"),
  result: jsonb("result"),
  createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
})

export const taxiRides = pgTable("taxi_rides", {
  id: uuid("id").defaultRandom().primaryKey(),
  tableId: uuid("table_id")
    .notNull()
    .references(() => tables.id, { onDelete: "cascade" }),
  baseKm: numeric("base_km", { precision: 5, scale: 1 }).notNull(),
  basePrice: integer("base_price").notNull(),
  perKmPrice: integer("per_km_price").notNull(),
  extraFromKm: numeric("extra_from_km", { precision: 5, scale: 1 }),
  extraPerKm: integer("extra_per_km"),
  surchargeFromTime: time("surcharge_from_time"),
  surchargeToTime: time("surcharge_to_time"),
  surchargeMultiplier: numeric("surcharge_multiplier", { precision: 3, scale: 2 }),
  totalDistance: numeric("total_distance", { precision: 6, scale: 1 }),
  totalPrice: integer("total_price"),
  createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
})

export const taxiSegments = pgTable("taxi_segments", {
  id: uuid("id").defaultRandom().primaryKey(),
  rideId: uuid("ride_id")
    .notNull()
    .references(() => taxiRides.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").references(() => tableMembers.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  distanceKm: numeric("distance_km", { precision: 5, scale: 1 }).notNull(),
  orderIndex: integer("order_index").notNull(),
  shareAmount: integer("share_amount"),
  createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
})

// =====================================================
// Relations
// =====================================================

export const usersRelations = relations(users, ({ many }) => ({
  accounts: many(accounts),
  sessions: many(sessions),
  ownedTables: many(tables),
  memberships: many(tableMembers),
}))

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, {
    fields: [accounts.userId],
    references: [users.id],
  }),
}))

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}))

export const tablesRelations = relations(tables, ({ one, many }) => ({
  owner: one(users, {
    fields: [tables.ownerUserId],
    references: [users.id],
  }),
  members: many(tableMembers),
  orders: many(orders),
  payments: many(payments),
  taxiRecords: many(taxiRecords),
  taxiRides: many(taxiRides),
}))

export const tableMembersRelations = relations(tableMembers, ({ one, many }) => ({
  table: one(tables, {
    fields: [tableMembers.tableId],
    references: [tables.id],
  }),
  user: one(users, {
    fields: [tableMembers.userId],
    references: [users.id],
  }),
  addedByUser: one(users, {
    fields: [tableMembers.addedByUserId],
    references: [users.id],
  }),
  orders: many(orders),
}))

export const ordersRelations = relations(orders, ({ one }) => ({
  table: one(tables, {
    fields: [orders.tableId],
    references: [tables.id],
  }),
  createdByUser: one(users, {
    fields: [orders.createdByUserId],
    references: [users.id],
  }),
  member: one(tableMembers, {
    fields: [orders.memberId],
    references: [tableMembers.id],
  }),
}))

export const paymentsRelations = relations(payments, ({ one }) => ({
  table: one(tables, {
    fields: [payments.tableId],
    references: [tables.id],
  }),
  fromMember: one(tableMembers, {
    fields: [payments.fromMemberId],
    references: [tableMembers.id],
    relationName: "paymentFrom",
  }),
  toMember: one(tableMembers, {
    fields: [payments.toMemberId],
    references: [tableMembers.id],
    relationName: "paymentTo",
  }),
}))

export const taxiRecordsRelations = relations(taxiRecords, ({ one }) => ({
  table: one(tables, {
    fields: [taxiRecords.tableId],
    references: [tables.id],
  }),
  createdByUser: one(users, {
    fields: [taxiRecords.createdByUserId],
    references: [users.id],
  }),
}))

export const taxiRidesRelations = relations(taxiRides, ({ one, many }) => ({
  table: one(tables, {
    fields: [taxiRides.tableId],
    references: [tables.id],
  }),
  segments: many(taxiSegments),
}))

export const taxiSegmentsRelations = relations(taxiSegments, ({ one }) => ({
  ride: one(taxiRides, {
    fields: [taxiSegments.rideId],
    references: [taxiRides.id],
  }),
  member: one(tableMembers, {
    fields: [taxiSegments.memberId],
    references: [tableMembers.id],
  }),
}))

// =====================================================
// Type Exports
// =====================================================

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert

export type Table = typeof tables.$inferSelect
export type NewTable = typeof tables.$inferInsert

export type TableMember = typeof tableMembers.$inferSelect
export type NewTableMember = typeof tableMembers.$inferInsert

export type Order = typeof orders.$inferSelect
export type NewOrder = typeof orders.$inferInsert

export type Payment = typeof payments.$inferSelect
export type NewPayment = typeof payments.$inferInsert

export type TaxiRecord = typeof taxiRecords.$inferSelect
export type NewTaxiRecord = typeof taxiRecords.$inferInsert

export type TaxiRide = typeof taxiRides.$inferSelect
export type NewTaxiRide = typeof taxiRides.$inferInsert

export type TaxiSegment = typeof taxiSegments.$inferSelect
export type NewTaxiSegment = typeof taxiSegments.$inferInsert
