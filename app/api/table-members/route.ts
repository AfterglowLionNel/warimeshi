import { readJson } from "@/lib/security/read-json";
import { NextResponse } from "next/server";
import { requestUserId } from "@/lib/auth/request-user";
import { tableWrite } from "@/lib/db/table-write";
import { canManageMember } from "@/lib/auth/table-policy";
import { db } from "@/lib/db";
import { users, tables, tableMembers, orders, payments } from "@/lib/db/schema";
import { eq, asc, and, or } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { decryptInvitePassword, isEncryptedInvitePassword } from "@/lib/crypto/invite-password";
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/origin-check";
import { z } from "zod";

const joinMemberSchema = z
  .object({
    tableId: z.string().uuid(),
    inviteToken: z.string().min(6).max(128).optional(),
    displayName: z.string().trim().min(1).max(50),
    invitePassword: z.string().trim().min(1).max(64).optional(),
    isGuest: z.boolean().optional().default(false),
  })
  .strict();

async function resolveUserId(request: Request) {
  const userId = await requestUserId(request);
  const [user] = userId ? await db.select({ isGuest: users.isGuestUser }).from(users).where(eq(users.id, userId)) : [];
  return { userId, isGuest: !!user?.isGuest };
}

async function isUserTableMemberWithGuest(userId: string, tableId: string, _isGuestUser: boolean, queryDb: Pick<typeof db, "select"> = db): Promise<boolean> {
  const [member] = await queryDb
    .select({ id: tableMembers.id })
    .from(tableMembers)
    .where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)))
    .limit(1);

  return !!member;
}

export async function POST(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  const { userId, isGuest: isGuestUser } = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await readJson(request);
  const parsed = joinMemberSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "リクエストの内容が不正です", details: parsed.error.issues.map((i) => i.message) },
      { status: 400 },
    );
  }
  const { tableId, displayName, invitePassword, isGuest, inviteToken } = parsed.data;

  // 同じ Wi-Fi の参加者をまとめて遮断しない。IP と本人の両方で試行を制限する。
  const ipLimit = await rateLimit(clientKey(request, `member-join:${tableId}`), { windowSec: 60, max: 60 });
  const userLimit = await rateLimit(`member-join:${tableId}:user:${userId}`, { windowSec: 60, max: 15 });
  const limit = !ipLimit.allowed ? ipLimit : userLimit;
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "試行回数が多すぎます。しばらく経ってから再度お試しください。" },
      { status: 429, headers: rateLimitHeaders(limit) },
    );
  }


  return tableWrite(tableId, "member:joined", async (db) => {
  // Ensure table exists and check archive/owner/lock status
  const [table] = await db
    .select({
      id: tables.id,
      ownerUserId: tables.ownerUserId,
      invitePassword: tables.invitePassword,
      inviteToken: tables.inviteToken,
      inviteTokenExpiresAt: tables.inviteTokenExpiresAt,
      isArchived: tables.isArchived,
      isLocked: tables.isLocked,
      autoLockAt: tables.autoLockAt,
    })
    .from(tables)
    .where(eq(tables.id, tableId))
    .limit(1);

  if (!table) {
    return NextResponse.json({ error: "テーブルが見つかりません" }, { status: 404 });
  }

  const isOwner = table.ownerUserId === userId;
  const [existing] = await db.select().from(tableMembers).where(and(eq(tableMembers.tableId, tableId), eq(tableMembers.userId, userId)));
  if (!isGuest && existing) return NextResponse.json({ success: true, memberId: existing.id });
  if (!isGuest && !isOwner && inviteToken !== table.inviteToken) return NextResponse.json({ error: "有効な招待リンクから参加してください" }, { status: 403 });

  // 招待トークンの有効期限チェック（オーナーはバイパス可能）
  if (!isOwner && table.inviteTokenExpiresAt && new Date(table.inviteTokenExpiresAt) < new Date()) {
    return NextResponse.json({ error: "招待リンクの有効期限が切れています" }, { status: 403 });
  }

  if (table.isArchived && !isOwner) {
    return NextResponse.json({ error: "This table is archived" }, { status: 403 });
  }

  // Check if table is locked (either manually or auto-locked)
  // オーナーはロックをバイパスできる
  const isAutoLocked = table.autoLockAt && new Date(table.autoLockAt) < new Date();
  if ((table.isLocked || isAutoLocked) && !isOwner) {
    return NextResponse.json({ error: "このセッションは参加を締め切りました" }, { status: 403 });
  }

  // Check invite password (only for non-owner regular joins)
  if (table.invitePassword && !isOwner && !isGuest) {
    if (!invitePassword) {
      return NextResponse.json({ error: "招待パスワードが正しくありません" }, { status: 403 });
    }
    const normalizedInput = invitePassword.trim().toUpperCase();
    let isValid = false;
    if (isEncryptedInvitePassword(table.invitePassword)) {
      const decrypted = decryptInvitePassword(table.invitePassword);
      isValid = decrypted !== null && normalizedInput === decrypted.toUpperCase();
    } else if (table.invitePassword.startsWith("$2")) {
      // 旧 bcrypt 形式 (移行期間用に残置)
      isValid = await bcrypt.compare(normalizedInput, table.invitePassword);
    } else {
      // 旧平文形式 (移行期間用に残置)
      isValid = normalizedInput === table.invitePassword.toUpperCase();
    }
    if (!isValid) {
      return NextResponse.json({ error: "招待パスワードが正しくありません" }, { status: 403 });
    }
  }

  if (isGuest) {
    // Guest member creation - caller must already be a member
    const isMember = await isUserTableMemberWithGuest(userId, tableId, isGuestUser, db);
    if (!isMember) {
      return NextResponse.json({ error: "アクセス権限がありません" }, { status: 403 });
    }

    try {
      const [newMember] = await db.insert(tableMembers).values({
        tableId,
        userId: null, // Guest members don't have a user account
        displayName,
        isMaster: false,
        isGuest: true,
        addedByUserId: userId,
      }).returning({ id: tableMembers.id });


      return NextResponse.json({ success: true, memberId: newMember.id });
    } catch (error) {
      console.error("Guest member creation error:", { type: error instanceof Error ? error.name : "UnknownError" });
      return NextResponse.json({ error: "Failed to add guest member" }, { status: 400 });
    }
  } else {
    // Regular member join - check if already a member
    const alreadyMember = await isUserTableMemberWithGuest(userId, tableId, isGuestUser, db);
    if (alreadyMember) {
      return NextResponse.json({ error: "既にこのテーブルのメンバーです" }, { status: 400 });
    }

    try {
      await db.insert(tableMembers).values({
        tableId,
        userId: userId,
        displayName,
        isMaster: false,
        isGuest: isGuestUser,
        addedByUserId: null,
      });


      return NextResponse.json({ success: true });
    } catch (error) {
      console.error("Member creation error:", { type: error instanceof Error ? error.name : "UnknownError" });
      return NextResponse.json({ error: "Failed to add member" }, { status: 400 });
    }
  }
  }, userId);
}

export async function GET(request: Request) {
  const { userId } = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const tableId = searchParams.get("tableId");

  if (!tableId || !z.string().uuid().safeParse(tableId).success) {
    return NextResponse.json({ error: "tableId is required" }, { status: 400 });
  }

  // Check table access
  const [table] = await db
    .select({ id: tables.id, ownerUserId: tables.ownerUserId, isArchived: tables.isArchived })
    .from(tables)
    .where(eq(tables.id, tableId))
    .limit(1);

  if (!table) {
    return NextResponse.json({ error: "テーブルが見つかりません" }, { status: 404 });
  }

  const isMember = await isUserTableMemberWithGuest(userId, tableId, false);
  const isOwner = table.ownerUserId === userId;

  if (table.isArchived && !isOwner) {
    return NextResponse.json({ error: "This table is archived" }, { status: 403 });
  }

  if (!isMember && !isOwner) {
    return NextResponse.json({ error: "アクセス権限がありません" }, { status: 403 });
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
      .orderBy(asc(tableMembers.joinedAt));

    return NextResponse.json({ data: members });
  } catch (error) {
    console.error("Members fetch error:", { type: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Failed to fetch members" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  const { userId } = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const memberId = searchParams.get("memberId");

  if (!memberId || !z.string().uuid().safeParse(memberId).success) {
    return NextResponse.json({ error: "memberId is required" }, { status: 400 });
  }

  const [initial] = await db.select({ tableId: tableMembers.tableId }).from(tableMembers).where(eq(tableMembers.id, memberId));
  if (!initial) return NextResponse.json({ error: "メンバーが見つかりません" }, { status: 404 });
  return tableWrite(initial.tableId, "member:left", async tx => {
    const [table] = await tx.select().from(tables).where(eq(tables.id, initial.tableId));
    const [member] = await tx.select().from(tableMembers).where(eq(tableMembers.id, memberId));
    const [caller] = await tx.select().from(tableMembers).where(and(eq(tableMembers.tableId, initial.tableId), eq(tableMembers.userId, userId)));
    if (!member) return NextResponse.json({ error: "メンバーが見つかりません" }, { status: 404 });
    if ((!caller && table.ownerUserId !== userId) || member.isMaster || member.userId === table.ownerUserId || !canManageMember(userId, table.ownerUserId, member)) {
      return NextResponse.json({ error: "このメンバーを削除する権限がありません" }, { status: 403 });
    }
    // Cascading member deletion must never erase orders or settlement history.
    const [order] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.memberId, memberId)).limit(1);
    const [payment] = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.tableId, initial.tableId), or(eq(payments.fromMemberId, memberId), eq(payments.toMemberId, memberId)))).limit(1);
    if (order || payment) return NextResponse.json({ error: "注文または支払い履歴のある参加者は削除できません。記録を保持しています。" }, { status: 409 });
    await tx.delete(tableMembers).where(eq(tableMembers.id, memberId));
    return NextResponse.json({ success: true });
  }, userId);
}
