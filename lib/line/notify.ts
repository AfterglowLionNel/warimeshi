import "server-only"
import { and, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { accounts, tables } from "@/lib/db/schema"
import { siteOrigin } from "@/lib/oauth/config"
import { getRecordForMember } from "@/lib/services/record"
import { pushMessages } from "./client"
import { lineChannel, lineEnabled, liffUrl } from "./config"
import { ordersCard, plain } from "./messages"

// AI アプリが LINE の写真から登録し終えたら、LINE のトークに結果を送る（1回につき1通）。
// 失敗しても AI アプリの操作は止めない。
export async function notifyPhotoRegistered(userId: string, tableId: string | null) {
  if (!lineEnabled() || !lineChannel()) return false
  try {
    const [account] = await db
      .select({ lineUserId: accounts.providerAccountId })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.provider, "line")))
      .limit(1)
    if (!account) return false
    const record = tableId ? await getRecordForMember(userId, tableId) : null
    const [row] =
      record && tableId
        ? await db
            .select({ inviteToken: tables.inviteToken })
            .from(tables)
            .where(eq(tables.id, tableId))
            .limit(1)
        : []
    if (!record || !row || !tableId) {
      await pushMessages(account.lineUserId, [plain("写真からの登録が終わりました。")])
      return true
    }
    const page = `/group/table/${row.inviteToken}`
    const link = (path: string) => liffUrl(path) ?? `${siteOrigin()}${path}`
    await pushMessages(account.lineUserId, [
      plain("写真から登録しました。"),
      ordersCard(tableId, record, {
        order: link(`${page}#menu`),
        web: link(page),
        settleWeb: link(`${page}#checkout`),
      }),
    ])
    return true
  } catch (error) {
    console.error("LINE notify failed", {
      type: error instanceof Error ? error.message.slice(0, 80) : "UnknownError",
    })
    return false
  }
}
