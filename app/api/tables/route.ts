import { readJson } from "@/lib/security/read-json";
import { NextResponse } from "next/server";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { requireSameOrigin } from "@/lib/security/origin-check";
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { createTable, createTableSchema, listTables } from "@/lib/services/tables";

async function resolveUserId(request: Request) {
  const userId = await requestUserId(request);
  const [user] = userId ? await db.select({ isGuest: users.isGuestUser }).from(users).where(eq(users.id, userId)) : [];
  return { userId, isGuest: !!user?.isGuest };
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
  return createTable(userId, isGuest, parsed.data);
}

export async function GET(request: Request) {
  const { userId } = await resolveUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return listTables(userId);
}
