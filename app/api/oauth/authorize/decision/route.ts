import { NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { resolveDbUserId } from "@/lib/auth/permissions"
import { decideAuthRequest } from "@/lib/oauth/server"
import { disabled } from "@/lib/oauth/http"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { readJson } from "@/lib/security/read-json"

// 同意画面からの承認・拒否。ログイン中の会員だけが、同じオリジンから送れる。
export async function POST(request: Request) {
  const off = disabled()
  if (off) return off
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail
  const session = await auth()
  const userId = session?.user?.id ? await resolveDbUserId(session.user.id) : null
  if (!userId)
    return NextResponse.json({ error: "ログインしてから操作してください。" }, { status: 401 })
  const parsed = z
    .object({ requestId: z.string().uuid(), approve: z.boolean() })
    .strict()
    .safeParse(await readJson(request))
  if (!parsed.success)
    return NextResponse.json({ error: "入力を確認してください。" }, { status: 400 })
  const result = await decideAuthRequest(parsed.data.requestId, userId, parsed.data.approve)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json(
    { redirect: result.redirect },
    { headers: { "Cache-Control": "no-store" } },
  )
}
