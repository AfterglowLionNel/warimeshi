import { notFound, redirect } from "next/navigation"
import { eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { resolveDbUserId } from "@/lib/auth/permissions"
import { db } from "@/lib/db"
import { accounts, users } from "@/lib/db/schema"
import { lineChatUrl, lineEnabled, lineSendUrl } from "@/lib/line/config"
import { checkLinkToken, findUserByLine, issueConfirmText } from "@/lib/line/identity"
import { mergeSummary, type MergeSummary } from "@/lib/services/account-merge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export const metadata = { title: "LINE に表示", robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

const PROVIDER_LABELS: Record<string, string> = { google: "Google", line: "LINE" }

const EXPIRED = { title: "このリンクは使えません", body: "期限（10分）が切れたか、正しくないリンクです。LINE のトークでもう一度「テーブルを表示」を押してください。" }
const GUEST = { title: "LINE に表示できません", body: "ログインせずに作ったテーブルは、LINE に表示できません。Google か LINE でログインしてから、もう一度お試しください。" }
const UNAVAILABLE = { title: "LINE に表示できません", body: "LINE の準備ができていません。しばらくしてから、もう一度お試しください。" }

// LINE の公式アカウントから開く画面。ここではつながない。ログインした人が、確認の文を LINE のトークから送ると、
// トーク側で確かめてからつなぐ。リンクを別の人に開かせても、その人の LINE からは確定できない。
export default async function LineLinkPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  if (!lineEnabled()) notFound()
  const { t } = await searchParams
  const token = typeof t === "string" ? t : ""
  const lineUserId = checkLinkToken(token)
  let user: typeof users.$inferSelect | undefined
  let providers: string[] = []
  let merge: MergeSummary | null = null
  let sendUrl: string | null = null
  if (lineUserId) {
    const session = await auth()
    const userId = session?.user?.id ? await resolveDbUserId(session.user.id) : null
    if (!userId) redirect(`/auth/login?redirect=${encodeURIComponent(`/line/link?t=${token}`)}`)
    ;[user] = await db.select().from(users).where(eq(users.id, userId))
    providers = (await db.select({ provider: accounts.provider }).from(accounts).where(eq(accounts.userId, userId))).map(a => a.provider)
    const linked = await findUserByLine(lineUserId)
    if (linked && linked.id !== userId) merge = await mergeSummary(linked.id)
    sendUrl = lineSendUrl(issueConfirmText(userId, lineUserId))
  }
  const message = !lineUserId ? EXPIRED : user?.isGuestUser ? GUEST : !sendUrl ? UNAVAILABLE : undefined

  return (
    <main className="min-h-screen flex flex-col">
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4">
          <h1 className="text-xl font-semibold">LINE に表示</h1>
        </div>
      </header>
      <div className="flex-1 container mx-auto px-4 py-6">
        <Card className="max-w-md mx-auto">
          {message ? (
            <>
              <CardHeader>
                <CardTitle>{message.title}</CardTitle>
                <CardDescription>{message.body}</CardDescription>
              </CardHeader>
              {lineChatUrl() && (
                <CardContent>
                  <Button asChild className="min-h-12 w-full"><a href={lineChatUrl()!}>LINE に戻る</a></Button>
                </CardContent>
              )}
            </>
          ) : (
            <>
              <CardHeader>
                <CardTitle>サイトのテーブルを LINE にも表示しますか</CardTitle>
                <CardDescription>下のボタンを押すと LINE のトークが開きます。入力されている文をそのまま送ってください。</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <dl className="space-y-1 text-sm text-muted-foreground">
                  <div className="flex gap-2"><dt className="shrink-0">ログイン中:</dt><dd className="break-all">{user?.nickname || user?.name || user?.email || "名前なし"}（{providers.length ? providers.map(p => PROVIDER_LABELS[p] ?? p).join("・") : "ゲスト"}）</dd></div>
                </dl>
                {merge ? (
                  <p className="text-sm text-muted-foreground">以前 LINE でログインしたときに作ったテーブル（{merge.tableCount}件）も、今ログインしているアカウントに移します。元には戻せません。</p>
                ) : (
                  <p className="text-sm text-muted-foreground">別のアカウントのテーブルを表示するときは、<a href="/auth/logout" className="underline underline-offset-4">ログアウト</a>してから、LINE でもう一度「テーブルを表示」を押してください。</p>
                )}
                <Button asChild className="min-h-12 w-full"><a href={sendUrl!}>LINE にも表示する</a></Button>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </main>
  )
}
