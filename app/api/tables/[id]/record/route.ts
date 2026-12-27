import { NextResponse } from "next/server"
import { z } from "zod"
import { requestUserId } from "@/lib/auth/request-user"
import { readJson } from "@/lib/security/read-json"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { setRecordSharing } from "@/lib/services/tables"
import { RECORD_PAGE_READY } from "@/lib/services/record"

// 会計の記録ページの共有を始める（enabled: true）・止める（enabled: false）。幹事だけ。
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!RECORD_PAGE_READY) return NextResponse.json({ error: "準備中です" }, { status: 404 })
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail
  const userId = await requestUserId(request)
  if (!userId) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  const { id } = await params
  const parsed = z
    .object({ enabled: z.boolean() })
    .strict()
    .safeParse(await readJson(request))
  if (!z.string().uuid().safeParse(id).success || !parsed.success)
    return NextResponse.json({ error: "入力を確認してください" }, { status: 400 })
  return setRecordSharing(userId, id, parsed.data.enabled)
}
