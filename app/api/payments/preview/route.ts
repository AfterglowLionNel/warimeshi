import { NextResponse } from "next/server"
import { requestUserId } from "@/lib/auth/request-user"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { readJson } from "@/lib/security/read-json"
import { rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit"
import { settleBodySchema, settleTable } from "@/lib/services/settlement"

export async function POST(request: Request) {
  const rejected = requireSameOrigin(request)
  if (rejected) return rejected
  const userId = await requestUserId(request)
  if (!userId)
    return NextResponse.json({ error: "もう一度テーブルに参加してください。" }, { status: 401 })
  const limit = await rateLimit(`payment-preview:${userId}`, { windowSec: 60, max: 120 })
  if (!limit.allowed)
    return NextResponse.json(
      { error: "少し待ってから、もう一度お試しください。" },
      { status: 429, headers: rateLimitHeaders(limit) },
    )

  const parsed = settleBodySchema.safeParse(await readJson(request))
  if (!parsed.success)
    return NextResponse.json({ error: "立て替えた人と金額を確認してください。" }, { status: 400 })
  const expectedRevision = request.headers.get("X-Settlement-Revision") ?? undefined
  if (expectedRevision !== undefined && !/^[0-9a-f]{64}$/.test(expectedRevision)) {
    return NextResponse.json({ error: "最新の会計を読み込んでください。" }, { status: 400 })
  }
  return settleTable(userId, parsed.data, { ownerOnly: true, dryRun: true, expectedRevision })
}
