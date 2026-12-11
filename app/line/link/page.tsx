import { notFound, redirect } from "next/navigation"
import { eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { resolveDbUserId } from "@/lib/auth/permissions"
import { db } from "@/lib/db"
import { accounts, users } from "@/lib/db/schema"
import { lineChatUrl, lineEnabled } from "@/lib/line/config"
import { checkLinkToken, findUserByLine } from "@/lib/line/identity"
import { mergeSummary, type MergeSummary } from "@/lib/services/account-merge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { linkLineAccount, mergeLineAccount } from "./actions"

export const metadata = { title: "LINE に表示", robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

const PROVIDER_LABELS: Record<string, string> = { google: "Google", line: "LINE" }

const RESULTS: Record<string, { title: string; body: string }> = {
  linked: { title: "LINE にも表示しました", body: "LINE のトークに戻り、下のメニューの「テーブル変更」からテーブルを選んでください。" },
  merged: { title: "LINE にも表示しました", body: "LINE のトークに戻り、下のメニューの「テーブル変更」からテーブルを選んでください。以前 LINE でログインしたときに作ったテーブルも、このアカウントに移りました。" },
  merged_recalc: { title: "LINE にも表示しました", body: "テーブルも移りました。両方のアカウントが参加していたテーブルは、精算をやり直す必要があります。幹事が精算の画面からもう一度確定してください。" },
  settled_conflict: { title: "LINE に表示できませんでした", body: "同じテーブルに両方のアカウントで参加していて、支払い済みかアーカイブの記録があります。データは変えていません。" },
  expired: { title: "このリンクは使えません", body: "期限（10分）が切れたか、正しくないリンクです。LINE のトークでもう一度「テーブルを表示」を押してください。" },
  other_account: { title: "LINE に表示できませんでした", body: "この LINE には、別のアカウントのテーブルを表示しています。" },
  has_other_line: { title: "LINE に表示できませんでした", body: "このアカウントのテーブルは、別の LINE に表示しています。" },
  guest: { title: "LINE に表示できませんでした", body: "ログインせずに作ったテーブルは、LINE に表示できません。Google か LINE でログインしてから、もう一度お試しください。" },
}

// LINE の公式アカウントから開く画面。ログイン中の会員に、トークの LINE をつなぐかを確認する。
export default async function LineLinkPage({ searchParams }: { searchParams: Promise<{ t?: string; result?: string; step?: string }> }) {
  if (!lineEnabled()) notFound()
  const { t, result, step } = await searchParams
  const done = result ? RESULTS[result] : undefined
  const token = typeof t === "string" ? t : ""
  const lineUserId = done ? null : checkLinkToken(token)
  const valid = !!lineUserId
  let user: typeof users.$inferSelect | undefined
  let providers: string[] = []
  let merge: MergeSummary | null = null
  if (valid) {
    const session = await auth()
    const userId = session?.user?.id ? await resolveDbUserId(session.user.id) : null
    if (!userId) redirect(`/auth/login?redirect=${encodeURIComponent(`/line/link?t=${token}`)}`)
    ;[user] = await db.select().from(users).where(eq(users.id, userId))
    providers = (await db.select({ provider: accounts.provider }).from(accounts).where(eq(accounts.userId, userId))).map(a => a.provider)
    const linked = step === "merge" ? await findUserByLine(lineUserId) : null
    if (linked && linked.id !== userId) merge = await mergeSummary(linked.id)
  }
  const message = done ?? (!valid ? RESULTS.expired : undefined)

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
          ) : merge ? (
            <>
              <CardHeader>
                <CardTitle>サイトのテーブルを LINE にも表示しますか</CardTitle>
                <CardDescription>サイトのテーブルを、LINE のトークにも表示します。以前 LINE でログインしたときに作ったテーブル（{merge.tableCount}件）も、今ログインしているアカウントに移します。元には戻せません。</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <dl className="space-y-1 text-sm text-muted-foreground">
                  <div className="flex gap-2"><dt className="shrink-0">ログイン中:</dt><dd className="break-all">{user?.nickname || user?.name || user?.email || "名前なし"}（{providers.length ? providers.map(p => PROVIDER_LABELS[p] ?? p).join("・") : "ゲスト"}）</dd></div>
                </dl>
                <p className="text-sm text-muted-foreground">同じテーブルに両方のアカウントで参加していて、支払い済みの記録があるときは、何も変えずに止めます。</p>
                <form action={mergeLineAccount}>
                  <input type="hidden" name="t" value={token} />
                  <Button type="submit" className="min-h-12 w-full">LINE にも表示する</Button>
                </form>
              </CardContent>
            </>
          ) : (
            <>
              <CardHeader>
                <CardTitle>サイトのテーブルを LINE にも表示しますか</CardTitle>
                <CardDescription>サイトのテーブルを、LINE のトークにも表示します。LINE から注文も入れられます。</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <dl className="space-y-1 text-sm text-muted-foreground">
                  <div className="flex gap-2"><dt className="shrink-0">ログイン中:</dt><dd className="break-all">{user?.nickname || user?.name || user?.email || "名前なし"}（{providers.length ? providers.map(p => PROVIDER_LABELS[p] ?? p).join("・") : "ゲスト"}）</dd></div>
                </dl>
                <p className="text-sm text-muted-foreground">別のアカウントのテーブルを表示するときは、<a href="/auth/logout" className="underline underline-offset-4">ログアウト</a>してから、LINE でもう一度「テーブルを表示」を押してください。</p>
                <form action={linkLineAccount}>
                  <input type="hidden" name="t" value={token} />
                  <Button type="submit" className="min-h-12 w-full">LINE にも表示する</Button>
                </form>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </main>
  )
}
