import { NextResponse } from "next/server"
import { z } from "zod"
import { inArray } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { resolveDbUserId } from "@/lib/auth/permissions"
import { db } from "@/lib/db"
import { oauthClients } from "@/lib/db/schema"
import { listGrants, revokeGrant } from "@/lib/oauth/server"
import { disabled } from "@/lib/oauth/http"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { readJson } from "@/lib/security/read-json"

// 設定画面の「連携中の AI アプリ」。本人の連携だけを一覧・解除できる。
async function currentUser() {
  const session = await auth()
  return session?.user?.id ? resolveDbUserId(session.user.id) : null
}

export async function GET() {
  const off = disabled()
  if (off) return off
  const userId = await currentUser()
  if (!userId) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  const grants = await listGrants(userId)
  const clients = grants.length ? await db.select().from(oauthClients).where(inArray(oauthClients.clientId, [...new Set(grants.map(g => g.clientId))])) : []
  const names = new Map(clients.map(c => [c.clientId, c.name]))
  return NextResponse.json({ grants: grants.map(g => ({ id: g.id, name: names.get(g.clientId) ?? "AI アプリ", scope: g.scope, createdAt: g.createdAt.toISOString(), lastUsedAt: g.lastUsedAt?.toISOString() ?? null })) }, { headers: { "Cache-Control": "no-store" } })
}

export async function DELETE(request: Request) {
  const off = disabled()
  if (off) return off
  const fail = requireSameOrigin(request)
  if (fail) return fail
  const userId = await currentUser()
  if (!userId) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  const parsed = z.object({ grantId: z.string().uuid() }).strict().safeParse(await readJson(request))
  if (!parsed.success) return NextResponse.json({ error: "入力を確認してください" }, { status: 400 })
  const done = await revokeGrant(userId, parsed.data.grantId)
  return done ? NextResponse.json({ success: true }) : NextResponse.json({ error: "連携が見つかりません" }, { status: 404 })
}

