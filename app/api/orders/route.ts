import { readJson } from "@/lib/security/read-json";
import { NextResponse } from "next/server";
import { requestUserId } from "@/lib/auth/request-user";
import { requireSameOrigin } from "@/lib/security/origin-check";
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { z } from "zod";
import { createOrders, listOrders, ordersBodySchema, sharedOrderEditSchema, updateSharedOrder } from "@/lib/services/orders";

export async function POST(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;

  // 注文作成は IP あたり 1 分 60 回まで
  const limit = await rateLimit(clientKey(request, "order-create"), { windowSec: 60, max: 60 });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "操作が早すぎます。少し待ってからお試しください。" },
      { status: 429, headers: rateLimitHeaders(limit) },
    );
  }

  const userId = await requestUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await readJson(request);
  const parsed = ordersBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "リクエストの内容が不正です", details: parsed.error.issues.map((i) => i.message) },
      { status: 400 },
    );
  }
  return createOrders(userId, parsed.data);
}

// A shared dish is one edit. Authorize and validate the whole group before writing any row.
export async function PATCH(request: Request) {
  const originFail = requireSameOrigin(request);
  if (originFail) return originFail;
  const userId = await requestUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = sharedOrderEditSchema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "品名・金額・共有する注文を確認してください" }, { status: 400 });
  return updateSharedOrder(userId, parsed.data);
}

export async function GET(request: Request) {
  const userId = await requestUserId(request);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const tableId = searchParams.get("tableId");

  if (!tableId || !z.string().uuid().safeParse(tableId).success) {
    return NextResponse.json({ error: "tableId is required" }, { status: 400 });
  }

  return listOrders(userId, tableId);
}
