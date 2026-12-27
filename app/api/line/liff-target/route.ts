import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { tables } from "@/lib/db/schema"
import { requestUserId } from "@/lib/auth/request-user"
import { lineEnabled } from "@/lib/line/config"
import { currentTableId } from "@/lib/line/state"

// LINE の下部メニューの「注文する」など、利用者ごとに行き先が変わるボタンの行き先を返す。
// LIFF の画面がログインしたあとに呼ぶ。

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  if (!lineEnabled()) return new NextResponse("Not Found", { status: 404 })
  const userId = await requestUserId(request)
  if (!userId) return NextResponse.json({ error: "ログインが必要です。" }, { status: 401 })
  const to = new URL(request.url).searchParams.get("to")
  const tableId = await currentTableId(userId)
  const [row] = tableId
    ? await db
        .select({ inviteToken: tables.inviteToken })
        .from(tables)
        .where(eq(tables.id, tableId))
        .limit(1)
    : []
  const page = row ? `/group/table/${row.inviteToken}` : null
  const path =
    to === "@order"
      ? page
        ? `${page}#menu`
        : "/group"
      : to === "@settle"
        ? page
          ? `${page}#checkout`
          : "/group"
        : to === "@create"
          ? "/group/create"
          : (page ?? "/group")
  return NextResponse.json({ path }, { headers: { "Cache-Control": "no-store" } })
}
