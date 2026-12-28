import { readJson } from "@/lib/security/read-json"
import { NextResponse } from "next/server"
import { z } from "zod"
import { requestUserId } from "@/lib/auth/request-user"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { setArchived } from "@/lib/services/tables"

const postSchema = z.object({
  tableId: z.string().uuid(),
  archive: z.boolean(),
})

export async function POST(request: Request) {
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail

  const userId = await requestUserId(request)
  if (!userId) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  }

  const parsed = postSchema.safeParse(await readJson(request))
  if (!parsed.success) {
    return NextResponse.json(
      { error: "操作を受け付けられませんでした。ページを開き直してください。" },
      { status: 400 },
    )
  }
  return setArchived(userId, parsed.data.tableId, parsed.data.archive)
}
