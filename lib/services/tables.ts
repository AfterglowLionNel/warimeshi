import "server-only"
import { NextResponse } from "next/server"
import { createHash, randomBytes } from "node:crypto"
import { z } from "zod"
import { eq, gt, inArray, desc, isNull, and, or, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { users, tables, tableMembers, orders, payments } from "@/lib/db/schema"
import { tableWrite } from "@/lib/db/table-write"
import { tableEvents } from "@/lib/events/table-events"
import { generateInviteToken } from "@/lib/utils/invite-token"
import { encryptInvitePassword, decryptInvitePassword } from "@/lib/crypto/invite-password"
import { matchesInvitePassword } from "./invite-password"
import { billInputs } from "./bill-inputs"
import { billingSettingsSchema, DEFAULT_BILLING, calculateBill } from "@/lib/utils/billing"
import { isUserTableMember } from "@/lib/auth/permissions"

// Web の会計 API と MCP の会計ツールが同じ作成・一覧・設定変更を使うための処理。

export const createTableSchema = z
  .object({
    tableName: z.string().trim().min(1).max(100),
    // ISO 8601 形式の日時文字列
    eventDate: z.string().datetime({ offset: true }).or(z.string().min(8).max(40)),
    displayName: z.string().trim().min(1).max(50),
    usePassword: z.boolean().optional().default(false),
    billingSettings: billingSettingsSchema.default(DEFAULT_BILLING),
    requestId: z.string().uuid().optional(),
    // 前の会計の参加者を、名前だけの参加者として写す。アカウントは結び付けない。
    copyMembersFromTableId: z.string().uuid().optional(),
    // 別の人を幹事にして作る。指定できるのは、自分も参加している会計にいる、アカウントのある参加者だけ。作った人は参加者として入る。
    ownerMember: z
      .object({ tableId: z.string().uuid(), memberId: z.string().uuid() })
      .strict()
      .optional(),
  })
  .strict()

export const PAYEE_NOTE_MAX = 200

export type CreateTableBody = z.infer<typeof createTableSchema>

function generateInvitePassword(length = 4): string {
  // 紛らわしい文字 (I, L, O, 0, 1) を除外
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ"
  const digits = "23456789"
  const all = letters + digits

  if (length < 4) throw new Error("Password length must be >= 4")

  // CSPRNG でインデックスを引く (modulo bias を避けるため十分な範囲を引いてから余りを取る)
  const pickIndex = (max: number): number => {
    const buf = new Uint32Array(1)
    const limit = Math.floor(0xffffffff / max) * max
    let value: number
    do {
      crypto.getRandomValues(buf)
      value = buf[0]
    } while (value >= limit)
    return value % max
  }

  const chars: string[] = []
  // 最低 1 文字ずつ英字と数字を保証
  chars.push(letters[pickIndex(letters.length)])
  chars.push(digits[pickIndex(digits.length)])
  for (let i = chars.length; i < length; i++) {
    chars.push(all[pickIndex(all.length)])
  }

  // Fisher-Yates シャッフル (CSPRNG)
  for (let i = chars.length - 1; i > 0; i--) {
    const j = pickIndex(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }

  return chars.join("")
}

// 「2026-02-31」のような存在しない日付を、翌月の日付に読み替えずに拒否する。
export function parseEventDate(value: string): Date | null {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const ymd = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (ymd) {
    const [, y, m, d] = ymd.map(Number)
    const check = new Date(Date.UTC(y, m - 1, d))
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d)
      return null
  }
  return date
}

/** 同じ番号で作成済みなら、その会計を返す。番号が同じで内容が違えば断る。まだ作成していなければ null。 */
async function replayCreation(
  queryDb: Pick<typeof db, "select">,
  creation: { userId: string; ownerId: string; requestId?: string; payloadHash: string },
) {
  const { userId, ownerId, requestId, payloadHash } = creation
  if (!requestId) return null
  const [previous] = await queryDb
    .select()
    .from(tables)
    .where(and(eq(tables.ownerUserId, ownerId), eq(tables.creationRequestId, requestId)))
  if (!previous) return null
  if (previous.creationPayloadHash !== payloadHash)
    return NextResponse.json(
      { error: "作成したあとに内容が変わっています。テーブル一覧を確認してください。" },
      { status: 409 },
    )
  return NextResponse.json({
    success: true,
    replayed: true,
    tableId: previous.id,
    inviteToken: previous.inviteToken,
    invitePassword:
      userId === ownerId && previous.invitePassword
        ? decryptInvitePassword(previous.invitePassword)
        : null,
  })
}

export async function createTable(userId: string, isGuest: boolean, data: CreateTableBody) {
  const { tableName, eventDate, displayName, usePassword } = data
  const payloadHash = createHash("sha256")
    .update(
      JSON.stringify({
        tableName,
        eventDate,
        displayName,
        usePassword,
        billingSettings: data.billingSettings,
        ...(data.copyMembersFromTableId
          ? { copyMembersFromTableId: data.copyMembersFromTableId }
          : {}),
        ...(data.ownerMember ? { ownerMember: data.ownerMember } : {}),
      }),
    )
    .digest("hex")

  // eventDate を Date に変換 (Invalid Date と存在しない日付を弾く)
  const eventDateObj = parseEventDate(eventDate)
  if (!eventDateObj) {
    return NextResponse.json({ error: "開催日を確認してください" }, { status: 400 })
  }

  const inviteToken = generateInviteToken()
  const autoLockAt = new Date(Date.now() + 12 * 60 * 60 * 1000)
  // 招待トークンの有効期限（デフォルト7日間）
  const inviteTokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  // 4 桁の英数字を生成。オーナーが共有ダイアログで再表示できるよう、
  // DB には AES-256-GCM で暗号化して保存する (鍵は INVITE_PASSWORD_SECRET から派生)。
  const plainPassword = usePassword ? generateInvitePassword().toUpperCase() : null
  const storedPassword = plainPassword ? encryptInvitePassword(plainPassword) : null

  try {
    return await db.transaction(async db => {
      const [identity] = await db.select().from(users).where(eq(users.id, userId)).for("share")
      if (
        !identity ||
        (identity.isGuestUser &&
          identity.guestTokenExpiresAt &&
          identity.guestTokenExpiresAt <= new Date())
      )
        return NextResponse.json(
          { error: "ログイン状態が変わりました。再読み込みしてください" },
          { status: 401 },
        )
      // 幹事にする別の人。知らない人を勝手に幹事にできないよう、自分も参加している会計の、アカウントのある参加者に限る。
      let owner: { userId: string; displayName: string; isGuest: boolean } | null = null
      if (data.ownerMember) {
        const source = await db
          .select({
            id: tableMembers.id,
            userId: tableMembers.userId,
            displayName: tableMembers.displayName,
          })
          .from(tableMembers)
          .where(eq(tableMembers.tableId, data.ownerMember.tableId))
        if (!source.some(member => member.userId === userId))
          return NextResponse.json(
            { error: "幹事にする人のいる会計に参加していません", code: "owner_source_forbidden" },
            { status: 403 },
          )
        const target = source.find(member => member.id === data.ownerMember!.memberId)
        if (!target)
          return NextResponse.json(
            { error: "幹事にする人が、その会計の参加者にいません", code: "unknown_member" },
            { status: 400 },
          )
        if (!target.userId)
          return NextResponse.json(
            {
              error:
                "名前だけの参加者は幹事にできません。本人が warimeshi で参加している必要があります。",
              code: "owner_needs_account",
            },
            { status: 400 },
          )
        if (target.userId !== userId) {
          const [account] = await db
            .select({
              isGuestUser: users.isGuestUser,
              guestTokenExpiresAt: users.guestTokenExpiresAt,
            })
            .from(users)
            .where(eq(users.id, target.userId))
          if (
            !account ||
            (account.isGuestUser &&
              account.guestTokenExpiresAt &&
              account.guestTokenExpiresAt <= new Date())
          )
            return NextResponse.json(
              { error: "この人のアカウントは使えなくなっています。", code: "owner_needs_account" },
              { status: 400 },
            )
          owner = {
            userId: target.userId,
            displayName: target.displayName,
            isGuest: account.isGuestUser,
          }
        }
      }
      const ownerId = owner?.userId ?? userId
      // 応答が届かずに送り直されたときは、写す元の会計などが変わっていても、作成済みと答える。
      const creation = { userId, ownerId, requestId: data.requestId, payloadHash }
      const replayed = await replayCreation(db, creation)
      if (replayed) return replayed
      // 写す元は、自分が参加している会計に限る。自分と幹事の行は別に作るので写さない。
      let copiedNames: string[] = []
      if (data.copyMembersFromTableId) {
        const source = await db
          .select({ userId: tableMembers.userId, displayName: tableMembers.displayName })
          .from(tableMembers)
          .where(eq(tableMembers.tableId, data.copyMembersFromTableId))
          .orderBy(tableMembers.joinedAt, tableMembers.id)
        if (!source.some(member => member.userId === userId))
          return NextResponse.json(
            { error: "写す元の会計に参加していません", code: "copy_source_forbidden" },
            { status: 403 },
          )
        copiedNames = [
          ...new Set(
            source
              .filter(member => member.userId !== userId && member.userId !== ownerId)
              .map(member => member.displayName),
          ),
        ].slice(0, 99)
      }
      try {
        calculateBill(0, data.billingSettings, 1 + Number(!!owner) + copiedNames.length)
      } catch {
        return NextResponse.json(
          { error: "参加人数に対してお通しまたはチャージの金額が大きすぎます。" },
          { status: 400 },
        )
      }
      const [newTable] = await db
        .insert(tables)
        .values({
          ownerUserId: ownerId,
          name: tableName,
          eventDate: eventDateObj,
          inviteToken,
          inviteTokenExpiresAt,
          invitePassword: storedPassword,
          autoLockAt,
          billingSettings: data.billingSettings,
          creationRequestId: data.requestId,
          creationPayloadHash: payloadHash,
        })
        .onConflictDoNothing()
        .returning()

      if (!newTable)
        return (
          (await replayCreation(db, creation)) ??
          NextResponse.json(
            { error: "テーブルを作成できませんでした。入力を確認して、もう一度お試しください。" },
            { status: 400 },
          )
        )

      // 参加の時刻を1ミリ秒ずつずらして入れる（同じ時刻だと並びが決まらない）。幹事、作った人、写した人の順。
      const joined = Date.now()
      const people = owner
        ? [
            {
              userId: owner.userId,
              displayName: owner.displayName,
              isMaster: true,
              isGuest: owner.isGuest,
            },
            { userId, displayName, isMaster: false, isGuest },
          ]
        : [{ userId, displayName, isMaster: true, isGuest }]
      await db.insert(tableMembers).values([
        ...people.map((person, index) => ({
          tableId: newTable.id,
          ...person,
          joinedAt: new Date(joined + index),
        })),
        ...copiedNames.map((name, index) => ({
          tableId: newTable.id,
          userId: null,
          displayName: name,
          isMaster: false,
          isGuest: true,
          addedByUserId: userId,
          joinedAt: new Date(joined + people.length + index),
        })),
      ])

      return NextResponse.json({
        success: true,
        tableId: newTable.id,
        inviteToken,
        invitePassword: userId === ownerId ? plainPassword : null,
        copiedMembers: copiedNames.length,
        ownerName: owner?.displayName ?? null,
      })
    })
  } catch (error) {
    console.error("Table creation error:", {
      type: error instanceof Error ? error.name : "UnknownError",
    })
    return NextResponse.json(
      {
        error:
          "テーブルを作成できたか確認できませんでした。少し待ってから、もう一度お試しください。",
      },
      { status: 503 },
    )
  }
}

/** Keep homepage, group list, API and MCP results on the same membership and billing rules. */
export async function getTableSummaries(userId: string, latestOpenOnly = false) {
  const now = new Date()
  // Select an open table before applying the limit. Closing admission does not erase membership or history.
  const scope = latestOpenOnly
    ? and(
        eq(tables.isArchived, false),
        eq(tables.isLocked, false),
        or(isNull(tables.autoLockAt), gt(tables.autoLockAt, now)),
        or(isNull(tables.inviteTokenExpiresAt), gt(tables.inviteTokenExpiresAt, now)),
      )
    : or(eq(tables.isArchived, false), eq(tables.ownerUserId, userId))
  const selection = db
    .select({
      id: tables.id,
      name: tables.name,
      eventDate: tables.eventDate,
      createdAt: tables.createdAt,
      inviteToken: tables.inviteToken,
      recordToken: tables.recordToken,
      isArchived: tables.isArchived,
      isLocked: tables.isLocked,
      autoLockAt: tables.autoLockAt,
      inviteExpiresAt: tables.inviteTokenExpiresAt,
      ownerUserId: tables.ownerUserId,
      isMaster: tableMembers.isMaster,
      billingSettings: tables.billingSettings,
    })
    .from(tableMembers)
    .innerJoin(tables, eq(tables.id, tableMembers.tableId))
    .where(and(eq(tableMembers.userId, userId), scope))
    .orderBy(desc(tables.eventDate), desc(tables.createdAt), desc(tables.id))

  const rows = await (latestOpenOnly ? selection.limit(1) : selection)
  if (!rows.length) return []
  const ids = rows.map(row => row.id)
  const [people, items] = await Promise.all([
    db
      .select({ tableId: tableMembers.tableId, count: sql<number>`count(*)::int` })
      .from(tableMembers)
      .where(inArray(tableMembers.tableId, ids))
      .groupBy(tableMembers.tableId),
    db
      .select({
        tableId: orders.tableId,
        count: sql<number>`count(distinct coalesce(${orders.sharedGroupId}, ${orders.id}))::int`,
        total: sql<string>`sum(${orders.lineTotal})`,
      })
      .from(orders)
      .where(and(inArray(orders.tableId, ids), isNull(orders.deletedAt)))
      .groupBy(orders.tableId),
  ])
  const members = new Map(people.map(p => [p.tableId, p.count]))
  const summaries = new Map(items.map(item => [item.tableId, item]))
  return rows.map(table => {
    const summary = summaries.get(table.id)
    const cutoff = Math.min(
      table.autoLockAt?.getTime() ?? Infinity,
      table.inviteExpiresAt?.getTime() ?? Infinity,
    )
    return {
      id: table.id,
      name: table.name,
      event_date: table.eventDate.toISOString().slice(0, 10),
      invite_token: table.inviteToken,
      is_archived: table.isArchived,
      is_master: table.isMaster,
      is_owner: table.ownerUserId === userId,
      is_locked: table.isLocked || cutoff <= now.getTime(),
      admission_ends_at: Number.isFinite(cutoff) ? new Date(cutoff).toISOString() : null,
      member_count: members.get(table.id) ?? 0,
      order_count: summary?.count ?? 0,
      total_amount: calculateBill(
        Number(summary?.total ?? 0),
        table.billingSettings,
        members.get(table.id) ?? 0,
      ).totalAmount,
      record_token: table.recordToken,
      created_at: table.createdAt.toISOString(),
    }
  })
}

export type TableSummary = Awaited<ReturnType<typeof getTableSummaries>>[number]

export async function listTables(userId: string) {
  try {
    return NextResponse.json(
      { tables: await getTableSummaries(userId) },
      {
        headers: { "Cache-Control": "private, no-store" },
      },
    )
  } catch (error) {
    console.error("Tables fetch error:", {
      type: error instanceof Error ? error.name : "UnknownError",
    })
    return NextResponse.json(
      { error: "テーブル一覧を読み込めませんでした。もう一度お試しください。" },
      { status: 500 },
    )
  }
}

export async function getTable(userId: string, tableId: string) {
  try {
    const [table] = await db
      .select({
        id: tables.id,
        ownerUserId: tables.ownerUserId,
        billingSettings: tables.billingSettings,
        billingVersion: tables.billingVersion,
        name: tables.name,
        eventDate: tables.eventDate,
        inviteToken: tables.inviteToken,
        inviteTokenExpiresAt: tables.inviteTokenExpiresAt,
        invitePassword: tables.invitePassword,
        isArchived: tables.isArchived,
        archivedAt: tables.archivedAt,
        isLocked: tables.isLocked,
        autoLockAt: tables.autoLockAt,
        payeeNote: tables.payeeNote,
        recordToken: tables.recordToken,
        createdAt: tables.createdAt,
        updatedAt: tables.updatedAt,
      })
      .from(tables)
      .where(eq(tables.id, tableId))
      .limit(1)

    if (!table) {
      return NextResponse.json({ error: "テーブルが見つかりません" }, { status: 404 })
    }

    // invite_token はメンバー (またはオーナー) のみに返す。
    // 招待URLは「URL を持っている人は参加できる」設計だが、
    // tableId しか知らない第三者に渡すべき情報ではない。
    const isOwner = table.ownerUserId === userId
    const isMember = isOwner ? true : await isUserTableMember(userId, tableId)

    if (!isMember || (table.isArchived && !isOwner))
      return NextResponse.json({ error: "アクセス権限がありません" }, { status: 403 })

    return NextResponse.json({
      id: table.id,
      owner_user_id: table.ownerUserId,
      billing_settings: table.billingSettings,
      billing_version: table.billingVersion,
      name: table.name,
      event_date: table.eventDate.toISOString().split("T")[0],
      invite_token: isMember ? table.inviteToken : null,
      invite_token_expires_at: table.inviteTokenExpiresAt?.toISOString() ?? null,
      has_invite_password: !!table.invitePassword,
      is_archived: table.isArchived,
      archived_at: table.archivedAt?.toISOString() ?? null,
      is_locked: table.isLocked,
      auto_lock_at: table.autoLockAt?.toISOString() ?? null,
      payee_note: table.payeeNote,
      // 記録のリンクは、共有中のときだけ参加者に返す。
      record_token: table.recordToken,
      created_at: table.createdAt.toISOString(),
      updated_at: table.updatedAt.toISOString(),
    })
  } catch (error) {
    console.error("Table fetch error:", {
      type: error instanceof Error ? error.name : "UnknownError",
    })
    return NextResponse.json(
      { error: "テーブルを読み込めませんでした。もう一度お試しください。" },
      { status: 400 },
    )
  }
}

export const updateTableSchema = z
  .object({
    expectedUpdatedAt: z.string().datetime({ offset: true }).optional(),
    name: z.string().trim().min(1).max(100).optional(),
    eventDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    isLocked: z.boolean().optional(),
    autoLockAt: z.string().datetime({ offset: true }).nullable().optional(),
    regenerateInviteToken: z.boolean().optional(),
    regenerateInvitePassword: z.literal(true).optional(),
    billingSettings: billingSettingsSchema.optional(),
    expectedBillingVersion: z.number().int().min(0).optional(),
    expectedBill: z
      .object({ memberCount: z.number().int().min(0), orderSubtotal: z.number().int().min(0) })
      .strict()
      .optional(),
    payeeNote: z.string().trim().max(PAYEE_NOTE_MAX).nullable().optional(),
  })
  .strict()
  .refine(value => {
    const changes = Object.keys(value).filter(
      k => k !== "expectedUpdatedAt" && k !== "expectedBillingVersion" && k !== "expectedBill",
    )
    return value.regenerateInvitePassword
      ? !!value.expectedUpdatedAt && changes.length === 1
      : changes.length > 0
  })

export async function updateTable(
  userId: string,
  tableId: string,
  body: z.infer<typeof updateTableSchema>,
) {
  return tableWrite(
    tableId,
    "table:updated",
    async db => {
      // Check ownership
      const [current] = await db.select().from(tables).where(eq(tables.id, tableId))
      const isOwner = current?.ownerUserId === userId
      if (!isOwner) {
        return NextResponse.json({ error: "この操作を行う権限がありません" }, { status: 403 })
      }

      try {
        if (
          body.expectedUpdatedAt &&
          current.updatedAt.getTime() !== new Date(body.expectedUpdatedAt).getTime()
        ) {
          return NextResponse.json(
            { error: "設定が更新されています。最新の情報を確認してください。" },
            { status: 409 },
          )
        }
        const updates: Record<string, unknown> = {}
        if (body.billingSettings) {
          if (body.expectedBillingVersion !== current.billingVersion)
            return NextResponse.json(
              {
                error:
                  "税・お通し・チャージの設定が更新されています。最新の設定を確認してください。",
              },
              { status: 409 },
            )
          const [paid] = await db
            .select({ id: payments.id })
            .from(payments)
            .where(and(eq(payments.tableId, tableId), eq(payments.isPaid, true)))
            .limit(1)
          if (paid)
            return NextResponse.json(
              {
                error:
                  "支払済みの記録があります。支払いを未払いに戻してから設定を変更してください。",
              },
              { status: 409 },
            )
          const { orderSubtotal, memberCount } = await billInputs(db, tableId)
          if (
            body.expectedBill &&
            (body.expectedBill.memberCount !== memberCount ||
              body.expectedBill.orderSubtotal !== orderSubtotal)
          ) {
            return NextResponse.json(
              { error: "参加人数か注文額が変わりました。合計を確認してください。" },
              { status: 409 },
            )
          }
          try {
            calculateBill(orderSubtotal, body.billingSettings, memberCount)
          } catch {
            return NextResponse.json(
              { error: "会計の合計額が上限を超えています。" },
              { status: 400 },
            )
          }
          updates.billingSettings = body.billingSettings
          updates.billingVersion = current.billingVersion + 1
        }

        // 受け取り先（PayPay の ID や振込先）。空にすると消す。
        if (body.payeeNote !== undefined) updates.payeeNote = body.payeeNote?.trim() || null

        // 会計名と日付。注文や精算の金額には関わらない。
        if (body.name !== undefined) updates.name = body.name.trim()
        if (body.eventDate !== undefined) {
          const eventDate = parseEventDate(body.eventDate)
          if (!eventDate)
            return NextResponse.json({ error: "日付を確認してください。" }, { status: 400 })
          updates.eventDate = eventDate
        }

        // Handle lock toggle
        if (typeof body.isLocked === "boolean") {
          updates.isLocked = body.isLocked
          // If unlocking, also reset autoLockAt to 12 hours from now
          if (!body.isLocked) {
            updates.autoLockAt = new Date(Date.now() + 12 * 60 * 60 * 1000)
          }
        }

        // Handle manual autoLockAt update
        if (body.autoLockAt !== undefined) {
          updates.autoLockAt = body.autoLockAt ? new Date(body.autoLockAt) : null
        }

        // Handle invite token regeneration (invalidates old token)
        let newInviteToken: string | undefined
        if (body.regenerateInviteToken === true) {
          newInviteToken = generateInviteToken()
          updates.inviteToken = newInviteToken
          // Reset expiration to 7 days from now
          updates.inviteTokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        }

        if (body.regenerateInvitePassword) {
          // Issue under the same parent lock as joins. Keep the secret out of PATCH,
          // event payloads and the shared view. Only the owner render can reveal it.
          if (!body.expectedUpdatedAt)
            return NextResponse.json({ error: "最新の設定を確認してください。" }, { status: 400 })
          let password = generateInvitePassword()
          while (
            current.invitePassword &&
            (await matchesInvitePassword(current.invitePassword, password))
          ) {
            password = generateInvitePassword()
          }
          updates.invitePassword = encryptInvitePassword(password)
        }
        updates.updatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1))

        await db.update(tables).set(updates).where(eq(tables.id, tableId))

        // Fetch updated table to return
        const [updatedTable] = await db
          .select({
            id: tables.id,
            name: tables.name,
            eventDate: tables.eventDate,
            billingSettings: tables.billingSettings,
            billingVersion: tables.billingVersion,
            isLocked: tables.isLocked,
            autoLockAt: tables.autoLockAt,
            inviteToken: tables.inviteToken,
            inviteTokenExpiresAt: tables.inviteTokenExpiresAt,
            payeeNote: tables.payeeNote,
          })
          .from(tables)
          .where(eq(tables.id, tableId))
          .limit(1)

        return NextResponse.json({
          success: true,
          name: updatedTable.name,
          event_date: updatedTable.eventDate.toISOString().split("T")[0],
          payee_note: updatedTable.payeeNote,
          billing_settings: updatedTable.billingSettings,
          billing_version: updatedTable.billingVersion,
          isLocked: updatedTable.isLocked,
          autoLockAt: updatedTable.autoLockAt?.toISOString() ?? null,
          inviteToken: newInviteToken ? updatedTable.inviteToken : undefined,
          inviteTokenExpiresAt: newInviteToken
            ? updatedTable.inviteTokenExpiresAt?.toISOString()
            : undefined,
        })
      } catch (error) {
        console.error("Table update error:", {
          type: error instanceof Error ? error.name : "UnknownError",
        })
        return NextResponse.json(
          { error: "テーブルを変更できませんでした。もう一度お試しください。" },
          { status: 400 },
        )
      }
    },
    userId,
  )
}

/** 会計を消す。幹事だけ。注文・参加者・精算・メニュー・タクシーの記録も一緒に消え、元に戻せない。 */
export async function deleteTable(userId: string, tableId: string) {
  try {
    const [table] = await db
      .select({ ownerUserId: tables.ownerUserId })
      .from(tables)
      .where(eq(tables.id, tableId))
      .limit(1)
    if (!table || table.ownerUserId !== userId)
      return NextResponse.json(
        { error: "テーブルを削除する権限がありません", code: "owner_only" },
        { status: 403 },
      )
    const deleted = await db
      .delete(tables)
      .where(and(eq(tables.id, tableId), eq(tables.ownerUserId, userId)))
      .returning({ id: tables.id })
    if (!deleted.length)
      return NextResponse.json(
        { error: "テーブルが変更されました。一覧を確認してください" },
        { status: 409 },
      )
    tableEvents.emitTableEvent(tableId, "member:left", {})
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Table deletion error:", {
      type: error instanceof Error ? error.name : "UnknownError",
    })
    return NextResponse.json(
      { error: "テーブルを削除できませんでした。もう一度お試しください。" },
      { status: 400 },
    )
  }
}

/**
 * 幹事を、会計のほかの参加者に替える。今の幹事だけができる。
 * 新しい幹事は自分のアカウントで参加している人に限る（名前だけの参加者には渡せない）。前の幹事は参加者として残る。
 */
export async function transferOwnership(userId: string, tableId: string, newOwnerMemberId: string) {
  return tableWrite(
    tableId,
    "table:updated",
    async tx => {
      const [table] = await tx
        .select({ ownerUserId: tables.ownerUserId })
        .from(tables)
        .where(eq(tables.id, tableId))
      if (table?.ownerUserId !== userId)
        return NextResponse.json(
          { error: "幹事の交代は、今の幹事だけができます", code: "owner_only" },
          { status: 403 },
        )
      const [target] = await tx
        .select()
        .from(tableMembers)
        .where(and(eq(tableMembers.id, newOwnerMemberId), eq(tableMembers.tableId, tableId)))
      if (!target)
        return NextResponse.json(
          { error: "その参加者はこの会計にいません", code: "unknown_member" },
          { status: 400 },
        )
      if (!target.userId)
        return NextResponse.json(
          {
            error:
              "名前だけの参加者は幹事にできません。本人が warimeshi で参加している必要があります。",
            code: "owner_needs_account",
          },
          { status: 400 },
        )
      if (target.userId === userId)
        return NextResponse.json(
          { error: "すでにこの会計の幹事です", code: "already_owner" },
          { status: 400 },
        )
      const [account] = await tx
        .select({ isGuestUser: users.isGuestUser, guestTokenExpiresAt: users.guestTokenExpiresAt })
        .from(users)
        .where(eq(users.id, target.userId))
      if (
        !account ||
        (account.isGuestUser &&
          account.guestTokenExpiresAt &&
          account.guestTokenExpiresAt <= new Date())
      )
        return NextResponse.json(
          { error: "この人のアカウントは使えなくなっています。", code: "owner_needs_account" },
          { status: 400 },
        )
      // 幹事の印（is_master）は一覧や招待の画面が読むので、持ち主と一緒に付け替える。
      await tx
        .update(tableMembers)
        .set({ isMaster: false })
        .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.isMaster, true)))
      await tx.update(tableMembers).set({ isMaster: true }).where(eq(tableMembers.id, target.id))
      await tx
        .update(tables)
        .set({ ownerUserId: target.userId, updatedAt: new Date() })
        .where(eq(tables.id, tableId))
      return NextResponse.json({
        success: true,
        newOwnerMemberId: target.id,
        newOwnerName: target.displayName,
        newOwnerIsGuest: account.isGuestUser,
      })
    },
    userId,
  )
}

/** 会計をアーカイブする・戻す。幹事だけ。アーカイブ済みの会計は、幹事だけが見られて、だれも変更できない。 */
export async function setArchived(userId: string, tableId: string, archive: boolean) {
  try {
    const [table] = await db
      .select({ ownerUserId: tables.ownerUserId })
      .from(tables)
      .where(eq(tables.id, tableId))
      .limit(1)
    if (!table || table.ownerUserId !== userId)
      return NextResponse.json(
        { error: "テーブルをアーカイブする権限がありません", code: "owner_only" },
        { status: 403 },
      )
    const changed = await db
      .update(tables)
      .set({ isArchived: archive, archivedAt: archive ? new Date() : null, updatedAt: new Date() })
      .where(and(eq(tables.id, tableId), eq(tables.ownerUserId, userId)))
      .returning({ id: tables.id })
    if (!changed.length)
      return NextResponse.json(
        { error: "テーブルが変更されました。一覧を確認してください" },
        { status: 409 },
      )
    tableEvents.emitTableEvent(tableId, "member:left", {})
    return NextResponse.json({ success: true, is_archived: archive })
  } catch (error) {
    console.error("Archive error:", { type: error instanceof Error ? error.name : "UnknownError" })
    return NextResponse.json(
      { error: "アーカイブの状態を変更できませんでした。もう一度お試しください。" },
      { status: 400 },
    )
  }
}

/** 会計の記録ページ（/record/<token>）の共有を始める・止める。幹事だけ。終わった（アーカイブ済みの）会計でも使える。 */
export async function setRecordSharing(userId: string, tableId: string, enabled: boolean) {
  try {
    return await db.transaction(async tx => {
      const [table] = await tx
        .select({ ownerUserId: tables.ownerUserId, recordToken: tables.recordToken })
        .from(tables)
        .where(eq(tables.id, tableId))
        .for("update")
      if (!table) return NextResponse.json({ error: "会計が見つかりません" }, { status: 404 })
      if (table.ownerUserId !== userId)
        return NextResponse.json(
          { error: "記録の共有は幹事だけが変えられます", code: "owner_only" },
          { status: 403 },
        )
      // すでに共有中なら同じリンクを返す。止めてからもう一度始めると、新しいリンクになる。
      const recordToken = enabled
        ? (table.recordToken ?? randomBytes(24).toString("base64url"))
        : null
      if (recordToken !== table.recordToken)
        await tx.update(tables).set({ recordToken }).where(eq(tables.id, tableId))
      return NextResponse.json({ success: true, record_token: recordToken })
    })
  } catch (error) {
    console.error("Record sharing error:", {
      type: error instanceof Error ? error.name : "UnknownError",
    })
    return NextResponse.json(
      { error: "保存を確認できません。通信が戻ってから再試行してください。" },
      { status: 503 },
    )
  }
}
