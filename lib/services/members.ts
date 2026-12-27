import { rateLimit } from "@/lib/security/rate-limit"
import "server-only"
import { NextResponse } from "next/server"
import { z } from "zod"
import { eq, asc, and, or, inArray, isNull } from "drizzle-orm"
import { db } from "@/lib/db"
import { users, tables, tableMembers, orders, payments } from "@/lib/db/schema"
import { billInputs } from "./bill-inputs"
import { calculateBill } from "@/lib/utils/billing"
import { tableWrite } from "@/lib/db/table-write"
import { canManageMember } from "@/lib/auth/table-policy"
import { matchesInvitePassword } from "./invite-password"

// Web の参加者 API と MCP の参加者ツールが同じ参加・代理追加・一覧を使うための処理。

export const joinMemberSchema = z
  .object({
    tableId: z.string().uuid(),
    inviteToken: z.string().min(6).max(128).optional(),
    displayName: z.string().trim().min(1).max(50),
    invitePassword: z.string().trim().min(1).max(64).optional(),
    isGuest: z.boolean().optional().default(false),
    // 名前だけの参加者を足すときの番号。同じ番号で送り直されても、1人だけ足す。
    requestId: z.string().uuid().optional(),
  })
  .strict()

async function isUserTableMemberWithGuest(
  userId: string,
  tableId: string,
  _isGuestUser: boolean,
  queryDb: Pick<typeof db, "select"> = db,
): Promise<boolean> {
  const [member] = await queryDb
    .select({ id: tableMembers.id })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
    .limit(1)

  return !!member
}

// viaLinkedGroup: 幹事が会計をつないだ LINE のグループから参加する。グループの人に限られるので、招待パスワードは求めない。
export async function joinOrAddMember(
  userId: string,
  isGuestUser: boolean,
  data: z.infer<typeof joinMemberSchema>,
  options: { viaLinkedGroup?: boolean } = {},
) {
  const { tableId, displayName, invitePassword, isGuest, inviteToken, requestId } = data
  return tableWrite(
    tableId,
    "member:joined",
    async db => {
      // Ensure table exists and check archive/owner/lock status
      const [table] = await db
        .select({
          id: tables.id,
          ownerUserId: tables.ownerUserId,
          invitePassword: tables.invitePassword,
          billingSettings: tables.billingSettings,
          inviteToken: tables.inviteToken,
          inviteTokenExpiresAt: tables.inviteTokenExpiresAt,
          isArchived: tables.isArchived,
          isLocked: tables.isLocked,
          autoLockAt: tables.autoLockAt,
        })
        .from(tables)
        .where(eq(tables.id, tableId))
        .limit(1)

      if (!table) {
        return NextResponse.json({ error: "テーブルが見つかりません" }, { status: 404 })
      }

      const isOwner = table.ownerUserId === userId
      const [existing] = await db
        .select()
        .from(tableMembers)
        .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
      if (!isGuest && existing) return NextResponse.json({ success: true, memberId: existing.id })
      if (!isGuest && !isOwner && inviteToken !== table.inviteToken)
        return NextResponse.json({ error: "有効な招待リンクから参加してください" }, { status: 403 })

      // 招待トークンの有効期限チェック（オーナーはバイパス可能）
      if (
        !isOwner &&
        table.inviteTokenExpiresAt &&
        new Date(table.inviteTokenExpiresAt) < new Date()
      ) {
        return NextResponse.json({ error: "招待リンクの有効期限が切れています" }, { status: 403 })
      }

      if (table.isArchived && !isOwner) {
        return NextResponse.json({ error: "このテーブルはアーカイブされています" }, { status: 403 })
      }

      // Check if table is locked (either manually or auto-locked)
      // オーナーはロックをバイパスできる
      const isAutoLocked = table.autoLockAt && new Date(table.autoLockAt) < new Date()
      if ((table.isLocked || isAutoLocked) && !isOwner) {
        return NextResponse.json({ error: "このセッションは参加を締め切りました" }, { status: 403 })
      }

      // Check invite password (only for non-owner regular joins)
      if (table.invitePassword && !isOwner && !isGuest && !options.viaLinkedGroup) {
        if (!invitePassword) {
          return NextResponse.json({ error: "招待パスワードが正しくありません" }, { status: 403 })
        }
        // パスワードは4文字なので、人や IP を変えて試されないように、テーブル全体でも回数を抑える。
        if (
          !(await rateLimit(`invite-password:${tableId}`, { windowSec: 3600, max: 60 })).allowed
        ) {
          return NextResponse.json(
            {
              error:
                "このテーブルはパスワードの試行が多すぎます。1時間ほどたってから、もう一度お試しください。",
            },
            { status: 429 },
          )
        }
        if (!(await matchesInvitePassword(table.invitePassword, invitePassword))) {
          return NextResponse.json({ error: "招待パスワードが正しくありません" }, { status: 403 })
        }
      }

      if (isGuest && !existing) {
        return NextResponse.json({ error: "アクセス権限がありません" }, { status: 403 })
      }

      if (isGuest && requestId) {
        const [added] = await db.select().from(tableMembers).where(eq(tableMembers.id, requestId))
        if (added) {
          const same =
            added.tableId === tableId &&
            added.addedByUserId === userId &&
            added.displayName === displayName
          return same
            ? NextResponse.json({ success: true, replayed: true, memberId: added.id })
            : NextResponse.json(
                { error: "追加したあとに内容が変わっています。参加者一覧を確認してください。" },
                { status: 409 },
              )
        }
      }

      if (
        table.billingSettings &&
        (table.billingSettings.coverUnitPrice ||
          ("chargeUnitPrice" in table.billingSettings && table.billingSettings.chargeUnitPrice))
      ) {
        const { orderSubtotal, memberCount } = await billInputs(db, tableId)
        try {
          calculateBill(orderSubtotal, table.billingSettings, memberCount + 1)
        } catch {
          return NextResponse.json(
            { error: "参加すると合計額が上限を超えます。幹事に料金の確認をお願いしてください。" },
            { status: 409 },
          )
        }
      }

      if (isGuest) {
        try {
          const [newMember] = await db
            .insert(tableMembers)
            .values({
              id: requestId,
              tableId,
              userId: null, // Guest members don't have a user account
              displayName,
              isMaster: false,
              isGuest: true,
              addedByUserId: userId,
            })
            .returning({ id: tableMembers.id })

          return NextResponse.json({ success: true, memberId: newMember.id })
        } catch (error) {
          console.error("Guest member creation error:", {
            type: error instanceof Error ? error.name : "UnknownError",
          })
          return NextResponse.json(
            { error: "参加者を追加できませんでした。もう一度お試しください。" },
            { status: 400 },
          )
        }
      } else {
        // Regular member join - check if already a member
        const alreadyMember = await isUserTableMemberWithGuest(userId, tableId, isGuestUser, db)
        if (alreadyMember) {
          return NextResponse.json({ error: "既にこのテーブルのメンバーです" }, { status: 400 })
        }

        try {
          await db.insert(tableMembers).values({
            tableId,
            userId: userId,
            displayName,
            isMaster: false,
            isGuest: isGuestUser,
            addedByUserId: null,
          })

          return NextResponse.json({ success: true })
        } catch (error) {
          console.error("Member creation error:", {
            type: error instanceof Error ? error.name : "UnknownError",
          })
          return NextResponse.json(
            { error: "参加できませんでした。もう一度お試しください。" },
            { status: 400 },
          )
        }
      }
    },
    userId,
  )
}

export async function listMembers(userId: string, tableId: string) {
  // Check table access
  const [table] = await db
    .select({ id: tables.id, ownerUserId: tables.ownerUserId, isArchived: tables.isArchived })
    .from(tables)
    .where(eq(tables.id, tableId))
    .limit(1)

  if (!table) {
    return NextResponse.json({ error: "テーブルが見つかりません" }, { status: 404 })
  }

  const isMember = await isUserTableMemberWithGuest(userId, tableId, false)
  const isOwner = table.ownerUserId === userId

  if (table.isArchived && !isOwner) {
    return NextResponse.json({ error: "このテーブルはアーカイブされています" }, { status: 403 })
  }

  if (!isMember && !isOwner) {
    return NextResponse.json({ error: "アクセス権限がありません" }, { status: 403 })
  }

  try {
    // user オブジェクトは表示用の最低限の項目のみ返す。
    // email / isAdmin / createdAt / updatedAt は他のメンバーへの第三者提供にあたるため返さない。
    const members = await db
      .select({
        id: tableMembers.id,
        tableId: tableMembers.tableId,
        userId: tableMembers.userId,
        displayName: tableMembers.displayName,
        isMaster: tableMembers.isMaster,
        isGuest: tableMembers.isGuest,
        addedByUserId: tableMembers.addedByUserId,
        joinedAt: tableMembers.joinedAt,
        user: {
          id: users.id,
          nickname: users.nickname,
        },
      })
      .from(tableMembers)
      .leftJoin(users, eq(tableMembers.userId, users.id))
      .where(eq(tableMembers.tableId, tableId))
      .orderBy(asc(tableMembers.joinedAt))

    return NextResponse.json({ data: members })
  } catch (error) {
    console.error("Members fetch error:", {
      type: error instanceof Error ? error.name : "UnknownError",
    })
    return NextResponse.json(
      { error: "参加者を読み込めませんでした。もう一度お試しください。" },
      { status: 400 },
    )
  }
}

/**
 * 参加者の表示名を直す。幹事・本人・名前だけの参加者を足した人ができる。
 * 精算の照合には名前も入っているので、精算のあとに直すと「再計算が必要」になる。
 */
export async function renameMember(userId: string, memberId: string, displayName: string) {
  const name = displayName.trim()
  if (!name || name.length > 50)
    return NextResponse.json({ error: "名前は1〜50文字で入力してください。" }, { status: 400 })
  const [initial] = await db
    .select({ tableId: tableMembers.tableId })
    .from(tableMembers)
    .where(eq(tableMembers.id, memberId))
  if (!initial) return NextResponse.json({ error: "メンバーが見つかりません" }, { status: 404 })
  return tableWrite(
    initial.tableId,
    "member:joined",
    async tx => {
      const [table] = await tx.select().from(tables).where(eq(tables.id, initial.tableId))
      const [member] = await tx.select().from(tableMembers).where(eq(tableMembers.id, memberId))
      const [caller] = await tx
        .select()
        .from(tableMembers)
        .where(and(eq(tableMembers.tableId, initial.tableId), eq(tableMembers.userId, userId)))
      if (!member) return NextResponse.json({ error: "メンバーが見つかりません" }, { status: 404 })
      if (
        (!caller && table.ownerUserId !== userId) ||
        !canManageMember(userId, table.ownerUserId, member)
      ) {
        return NextResponse.json(
          { error: "この参加者の名前を変える権限がありません。本人か幹事に依頼してください。" },
          { status: 403 },
        )
      }
      if (member.displayName === name)
        return NextResponse.json({
          success: true,
          displayName: name,
          previousName: name,
          settlementNeedsRecalculation: false,
        })
      await tx.update(tableMembers).set({ displayName: name }).where(eq(tableMembers.id, memberId))
      const settled = !!(table.settlementSettings as { payerId?: string } | null)?.payerId
      return NextResponse.json({
        success: true,
        displayName: name,
        previousName: member.displayName,
        settlementNeedsRecalculation: settled,
      })
    },
    userId,
  )
}

export async function removeMember(userId: string, memberId: string) {
  const [initial] = await db
    .select({ tableId: tableMembers.tableId })
    .from(tableMembers)
    .where(eq(tableMembers.id, memberId))
  if (!initial) return NextResponse.json({ error: "メンバーが見つかりません" }, { status: 404 })
  return tableWrite(
    initial.tableId,
    "member:left",
    async tx => {
      const [table] = await tx.select().from(tables).where(eq(tables.id, initial.tableId))
      const [member] = await tx.select().from(tableMembers).where(eq(tableMembers.id, memberId))
      const [caller] = await tx
        .select()
        .from(tableMembers)
        .where(and(eq(tableMembers.tableId, initial.tableId), eq(tableMembers.userId, userId)))
      if (!member) return NextResponse.json({ error: "メンバーが見つかりません" }, { status: 404 })
      if (
        (!caller && table.ownerUserId !== userId) ||
        member.isMaster ||
        member.userId === table.ownerUserId ||
        !canManageMember(userId, table.ownerUserId, member)
      ) {
        return NextResponse.json(
          { error: "このメンバーを削除する権限がありません" },
          { status: 403 },
        )
      }
      // 参加者を消すと注文と支払いも一緒に消える（外部キーの cascade）。有効な注文と、
      // 支払い済み・受け取り役の記録は消さない。削除済みの注文と未払いの行だけなら外せる。
      const [order] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.memberId, memberId), isNull(orders.deletedAt)))
        .limit(1)
      if (order)
        return NextResponse.json(
          {
            error:
              "注文が残っている参加者は削除できません。先に注文を別の人へ移すか削除してください。",
            code: "member_has_orders",
          },
          { status: 409 },
        )
      const related = await tx
        .select({ id: payments.id, fromMemberId: payments.fromMemberId, isPaid: payments.isPaid })
        .from(payments)
        .where(
          and(
            eq(payments.tableId, initial.tableId),
            or(eq(payments.fromMemberId, memberId), eq(payments.toMemberId, memberId)),
          ),
        )
        .for("update")
      const paidBy =
        (table.settlementSettings as { payers?: { memberId: string }[] } | null)?.payers ?? []
      if (
        related.some(p => p.isPaid || p.fromMemberId !== memberId) ||
        paidBy.some(p => p.memberId === memberId)
      ) {
        return NextResponse.json(
          {
            error:
              "支払い済みの記録がある参加者と、受け取り役の参加者は削除できません。記録を保持しています。",
            code: "member_has_payments",
          },
          { status: 409 },
        )
      }
      // 未払いの行は、参加者が変わった時点で古い精算のもの。消したあと、精算は「再計算が必要」と表示される。
      if (related.length)
        await tx.delete(payments).where(
          inArray(
            payments.id,
            related.map(p => p.id),
          ),
        )
      await tx.delete(tableMembers).where(eq(tableMembers.id, memberId))
      return NextResponse.json({ success: true, settlementReset: related.length > 0 })
    },
    userId,
  )
}
