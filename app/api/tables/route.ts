import { readJson } from "@/lib/security/read-json";
import { NextResponse } from "next/server";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { users, tables, tableMembers, orders } from "@/lib/db/schema";
import { eq, inArray, desc, isNull, and, or, sql } from "drizzle-orm";
import { generateInviteToken } from "@/lib/utils/invite-token";
import { encryptInvitePassword } from "@/lib/crypto/invite-password";
import { requireSameOrigin } from "@/lib/security/origin-check";
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { z } from "zod";
import { createHash } from "node:crypto";
import { billingSettingsSchema, DEFAULT_BILLING, calculateBill } from "@/lib/utils/billing";
import { decryptInvitePassword } from "@/lib/crypto/invite-password";

const createTableSchema = z
  .object({
    tableName: z.string().trim().min(1).max(100),
    // ISO 8601 形式の日時文字列
    eventDate: z.string().datetime({ offset: true }).or(z.string().min(8).max(40)),
    displayName: z.string().trim().min(1).max(50),
    usePassword: z.boolean().optional().default(false),
    billingSettings: billingSettingsSchema.default(DEFAULT_BILLING),
    requestId: z.string().uuid().optional(),
  })
  .strict();

async function resolveUserId(request: Request) {
  const userId = await requestUserId(request);
  const [user] = userId ? await db.select({ isGuest: users.isGuestUser }).from(users).where(eq(users.id, userId)) : [];
  return { userId, isGuest: !!user?.isGuest };
}

function generateInvitePassword(length = 4): string {
  // 紛らわしい文字 (I, L, O, 0, 1) を除外
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = letters + digits;

  if (length < 4) throw new Error("Password length must be >= 4");

  // CSPRNG でインデックスを引く (modulo bias を避けるため十分な範囲を引いてから余りを取る)
  const pickIndex = (max: number): number => {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0xffffffff / max) * max;
    let value: number;
    do {
      crypto.getRandomValues(buf);
      value = buf[0];
    } while (value >= limit);
    return value % max;
  };

  const chars: string[] = [];
  // 最低 1 文字ずつ英字と数字を保証
  chars.push(letters[pickIndex(letters.length)]);
  chars.push(digits[pickIndex(digits.length)]);
  for (let i = chars.length; i < length; i++) {
    chars.push(all[pickIndex(all.length)]);
  }

  // Fisher-Yates シャッフル (CSPRNG)
  for (let i = chars.length - 1; i > 0; i--) {
    const j = pickIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join("");
}

export async function POST(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  // テーブル作成は IP あたり 1 時間 30 回まで (量産防止)
  const limit = await rateLimit(clientKey(request, "table-create"), { windowSec: 3600, max: 30 });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "テーブル作成の試行回数が上限に達しました。しばらく経ってからお試しください。" },
      { status: 429, headers: rateLimitHeaders(limit) },
    );
  }

  const { userId, isGuest } = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await readJson(request);
  const parsed = createTableSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "リクエストの内容が不正です", details: parsed.error.issues.map((i) => i.message) },
      { status: 400 },
    );
  }
  const { tableName, eventDate, displayName, usePassword } = parsed.data;
  const payloadHash = createHash("sha256").update(JSON.stringify({ tableName, eventDate, displayName, usePassword, billingSettings: parsed.data.billingSettings })).digest("hex");

  // eventDate を Date に変換 (Invalid Date を弾く)
  const eventDateObj = new Date(eventDate);
  if (Number.isNaN(eventDateObj.getTime())) {
    return NextResponse.json({ error: "eventDate が不正な日付です" }, { status: 400 });
  }

  const inviteToken = generateInviteToken();
  const autoLockAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
  // 招待トークンの有効期限（デフォルト7日間）
  const inviteTokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  // 4 桁の英数字を生成。オーナーが共有ダイアログで再表示できるよう、
  // DB には AES-256-GCM で暗号化して保存する (鍵は AUTH_SECRET から派生)。
  const plainPassword = usePassword ? generateInvitePassword().toUpperCase() : null;
  const storedPassword = plainPassword ? encryptInvitePassword(plainPassword) : null;

  try {
    return await db.transaction(async db => {
    const [identity] = await db.select().from(users).where(eq(users.id, userId)).for("share");
    if (!identity || (identity.isGuestUser && identity.guestTokenExpiresAt && identity.guestTokenExpiresAt <= new Date())) return NextResponse.json({ error: "認証情報が変更されました。再読み込みしてください" }, { status: 401 });
    const [newTable] = await db
      .insert(tables)
      .values({
        ownerUserId: userId,
        name: tableName,
        eventDate: eventDateObj,
        inviteToken,
        inviteTokenExpiresAt,
        invitePassword: storedPassword,
        autoLockAt,
        billingSettings: parsed.data.billingSettings,
        creationRequestId: parsed.data.requestId,
        creationPayloadHash: payloadHash,
      })
      .onConflictDoNothing()
      .returning();

    if (!newTable) {
      if (parsed.data.requestId) {
        const [previous] = await db.select().from(tables).where(and(eq(tables.ownerUserId, userId), eq(tables.creationRequestId, parsed.data.requestId)));
        if (previous?.creationPayloadHash === payloadHash) return NextResponse.json({ success: true, inviteToken: previous.inviteToken, invitePassword: previous.invitePassword ? decryptInvitePassword(previous.invitePassword) : null });
        return NextResponse.json({ error: "同じ作成操作の内容が変わっています。テーブル一覧を確認してください。" }, { status: 409 });
      }
      return NextResponse.json({ error: "Failed to create table" }, { status: 400 });
    }

    await db.insert(tableMembers).values({
      tableId: newTable.id,
      userId: userId,
      displayName,
      isMaster: true,
      isGuest: isGuest,
    });

    return NextResponse.json({ success: true, inviteToken, invitePassword: plainPassword });
    });
  } catch (error) {
    console.error("Table creation error:", { type: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Failed to create table" }, { status: 400 });
  }
}

export async function GET(request: Request) {
  const { userId } = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const memberships = await db
      .select({
        tableId: tableMembers.tableId,
        isMaster: tableMembers.isMaster,
      })
      .from(tableMembers)
      .where(eq(tableMembers.userId, userId));

    const tableIds = memberships.map((m) => m.tableId);

    if (tableIds.length === 0) {
      return NextResponse.json({ tables: [] });
    }

    const tablesData = await db
      .select()
      .from(tables)
      .where(and(inArray(tables.id, tableIds), or(eq(tables.isArchived, false), eq(tables.ownerUserId, userId))))
      .orderBy(desc(tables.eventDate));

    const memberCounts = await Promise.all(
      tablesData.map(async (table) => {
        const members = await db
          .select({ id: tableMembers.id })
          .from(tableMembers)
          .where(eq(tableMembers.tableId, table.id));
        return { tableId: table.id, count: members.length };
      })
    );

    const orderSummaries = await db
      .select({
        tableId: orders.tableId,
        count: sql<number>`count(*)::int`,
        total: sql<number>`coalesce(sum(${orders.lineTotal}), 0)::int`,
      })
      .from(orders)
      .where(and(inArray(orders.tableId, tableIds), isNull(orders.deletedAt)))
      .groupBy(orders.tableId);

    const tablesWithDetails = tablesData.map((table) => {
      const membership = memberships.find((m) => m.tableId === table.id);
      const countData = memberCounts.find((c) => c.tableId === table.id);
      const summary = orderSummaries.find((s) => s.tableId === table.id);
      return {
        id: table.id,
        name: table.name,
        event_date: table.eventDate.toISOString().split("T")[0],
        invite_token: table.inviteToken,
        is_archived: table.isArchived,
        is_master: membership?.isMaster || false,
        member_count: countData?.count || 0,
        order_count: Number(summary?.count ?? 0),
        total_amount: calculateBill(Number(summary?.total ?? 0), table.billingSettings).totalAmount,
      };
    });

    return NextResponse.json({ tables: tablesWithDetails });
  } catch (error) {
    console.error("Tables fetch error:", { type: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Failed to fetch tables" }, { status: 500 });
  }
}
