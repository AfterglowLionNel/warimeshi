import { readJson } from "@/lib/security/read-json"
import { NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { requireSameOrigin } from "@/lib/security/origin-check"

const patchSchema = z.object({
  nickname: z.string().trim().max(50),
})

export async function PATCH(request: Request) {
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail

  const session = await auth()

  if (!session?.user?.id) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  }

  const body = await readJson(request)
  const parsed = patchSchema.safeParse(body)

  if (!parsed.success) {
    return NextResponse.json({ error: "名前は50文字以内で入力してください" }, { status: 400 })
  }

  const nickname = parsed.data.nickname

  try {
    // Try to update by session ID first
    const result = await db
      .update(users)
      .set({
        nickname: nickname || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, session.user.id))
      .returning({ id: users.id })

    if (!result.length)
      return NextResponse.json(
        { error: "アカウントを確認できません。再ログインしてください" },
        { status: 403 },
      )

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Profile update error:", {
      type: error instanceof Error ? error.name : "UnknownError",
    })
    return NextResponse.json(
      { error: "名前を保存できませんでした。もう一度お試しください。" },
      { status: 400 },
    )
  }
}

export async function GET() {
  const session = await auth()

  if (!session?.user?.id) {
    return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  }

  const [dbUser] = await db
    .select({ id: users.id, nickname: users.nickname, email: users.email, image: users.image })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1)

  if (!dbUser)
    return NextResponse.json(
      { error: "アカウントを確認できません。再ログインしてください" },
      { status: 403 },
    )

  return NextResponse.json({
    id: dbUser?.id ?? session.user.id,
    email: session.user.email ?? dbUser?.email,
    nickname: dbUser?.nickname ?? null,
    image: session.user.image ?? dbUser?.image ?? null,
  })
}
