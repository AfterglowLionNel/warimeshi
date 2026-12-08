import { readJson } from "@/lib/security/read-json";
import { NextResponse } from "next/server";
import { requestUserId } from "@/lib/auth/request-user";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { requireSameOrigin } from "@/lib/security/origin-check";
import { z } from "zod";
import { joinMemberSchema, joinOrAddMember, listMembers, removeMember } from "@/lib/services/members";

async function resolveUserId(request: Request) {
  const userId = await requestUserId(request);
  const [user] = userId ? await db.select({ isGuest: users.isGuestUser }).from(users).where(eq(users.id, userId)) : [];
  return { userId, isGuest: !!user?.isGuest };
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
  const { tableId } = parsed.data;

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


  return joinOrAddMember(userId, isGuestUser, parsed.data);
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

  return listMembers(userId, tableId);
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

  return removeMember(userId, memberId);
}
