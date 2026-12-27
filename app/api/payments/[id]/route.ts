import { readJson } from "@/lib/security/read-json"
import { NextResponse } from "next/server"
import { z } from "zod"
import { requestUserId } from "@/lib/auth/request-user"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { setPaymentPaid } from "@/lib/services/settlement"

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail
  const userId = await requestUserId(request)
  if (!userId) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  const { id } = await params
  const parsed = z
    .object({ isPaid: z.boolean() })
    .strict()
    .safeParse(await readJson(request))
  if (!z.string().uuid().safeParse(id).success || !parsed.success) {
    return NextResponse.json({ error: "入力を確認してください" }, { status: 400 })
  }
  return setPaymentPaid(userId, id, parsed.data.isPaid)
}
