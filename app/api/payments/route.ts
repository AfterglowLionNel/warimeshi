import { readJson } from "@/lib/security/read-json"
import { NextResponse } from "next/server"
import { requestUserId } from "@/lib/auth/request-user"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit"
import { z } from "zod"
import { getSettlement, settleBodySchema, settleTable } from "@/lib/services/settlement"

const resolveUserId = requestUserId

export async function POST(request: Request) {
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail

  // 会計確定は IP あたり 1 分 30 回まで
  const limit = await rateLimit(clientKey(request, "payment-create"), { windowSec: 60, max: 30 })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "操作が早すぎます。少し待ってからお試しください。" },
      { status: 429, headers: rateLimitHeaders(limit) },
    )
  }

  const userId = await resolveUserId(request)
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const parsed = settleBodySchema.safeParse(await readJson(request))
  if (!parsed.success)
    return NextResponse.json(
      { error: "分け方の入力が不正です。参加者と金額を確認してください。" },
      { status: 400 },
    )
  // 誰が払うか・誰を0円にするかを決め直せるのは幹事だけ。
  const expectedSnapshot = request.headers.get("X-Settlement-Snapshot") ?? undefined
  const expectedRevision = request.headers.get("X-Settlement-Revision") ?? undefined
  if (
    [expectedSnapshot, expectedRevision].some(
      value => value !== undefined && !/^[0-9a-f]{64}$/.test(value),
    )
  ) {
    return NextResponse.json({ error: "会計のプレビューをやり直してください。" }, { status: 400 })
  }
  return settleTable(userId, parsed.data, { ownerOnly: true, expectedSnapshot, expectedRevision })
}

export async function GET(request: Request) {
  const userId = await resolveUserId(request)
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const tableId = searchParams.get("tableId")

  if (!tableId || !z.string().uuid().safeParse(tableId).success) {
    return NextResponse.json({ error: "tableId is required" }, { status: 400 })
  }

  return getSettlement(userId, tableId)
}
