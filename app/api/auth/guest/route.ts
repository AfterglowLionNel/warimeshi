import { readJson } from "@/lib/security/read-json"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { getUserByGuestToken } from "@/lib/auth/permissions"
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit"
import { requireSameOrigin } from "@/lib/security/origin-check"

const COOKIE = "wm_guest_token"
const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
}
function responseFor(
  user: {
    id: string
    nickname: string | null
    guestToken: string | null
    guestTokenExpiresAt: Date | null
  },
  includeToken = false,
) {
  const response = NextResponse.json(
    {
      userId: user.id,
      nickname: user.nickname,
      ...(includeToken ? { guestToken: user.guestToken } : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  )
  if (user.guestToken && user.guestTokenExpiresAt)
    response.cookies.set(COOKIE, user.guestToken, {
      ...cookieOptions,
      expires: user.guestTokenExpiresAt,
    })
  return response
}
export async function POST(request: Request) {
  const fail = requireSameOrigin(request)
  if (fail) return fail
  const parsed = z
    .object({ displayName: z.string().trim().max(50).optional() })
    .strict()
    .safeParse(await readJson(request))
  if (!parsed.success)
    return NextResponse.json({ error: "名前を確認してください" }, { status: 400 })
  try {
    const token = (await cookies()).get(COOKIE)?.value
    const existing = token ? await getUserByGuestToken(token) : null
    if (existing) return responseFor(existing, true)
    const limit = await rateLimit(clientKey(request, "guest-create"), { windowSec: 3600, max: 60 })
    if (!limit.allowed)
      return NextResponse.json(
        { error: `${limit.retryAfterSec}秒たってから、もう一度お試しください` },
        { status: 429, headers: rateLimitHeaders(limit) },
      )
    const [user] = await db
      .insert(users)
      .values({
        nickname: parsed.data.displayName || "ゲスト",
        isGuestUser: true,
        guestToken: crypto.randomUUID(),
        guestTokenExpiresAt: new Date(Date.now() + 30 * 86400000),
      })
      .returning()
    return responseFor(user, true)
  } catch {
    console.error("Guest creation failed")
    return NextResponse.json(
      { error: "ゲスト情報を確認できません。通信が戻ってから再試行してください" },
      { status: 503 },
    )
  }
}
export async function GET(request: Request) {
  // Never accept credentials in a URL. A header token is also used to restore the cookie.
  const token = request.headers.get("X-Guest-Token") || (await cookies()).get(COOKIE)?.value
  if (!token || !z.string().uuid().safeParse(token).success)
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  try {
    const user = await getUserByGuestToken(token)
    if (!user)
      return NextResponse.json({ error: "ゲスト情報の有効期限が切れています" }, { status: 401 })
    return responseFor(user)
  } catch {
    console.error("Guest validation failed")
    return NextResponse.json(
      { error: "ゲスト情報を確認できません。通信が戻ってから再試行してください" },
      { status: 503 },
    )
  }
}
export async function DELETE(request: Request) {
  const fail = requireSameOrigin(request)
  if (fail) return fail
  const response = NextResponse.json({ success: true })
  response.cookies.set(COOKIE, "", { ...cookieOptions, maxAge: 0 })
  return response
}
