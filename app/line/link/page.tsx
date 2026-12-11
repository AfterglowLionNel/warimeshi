import { notFound, redirect } from "next/navigation"
import { eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { resolveDbUserId } from "@/lib/auth/permissions"
import { db } from "@/lib/db"
import { accounts, users } from "@/lib/db/schema"
import { lineEnabled } from "@/lib/line/config"
import { checkLinkToken } from "@/lib/line/identity"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { linkLineAccount } from "./actions"

export const metadata = { title: "LINE とつなぐ", robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

const PROVIDER_LABELS: Record<string, string> = { google: "Google", line: "LINE" }

const RESULTS: Record<string, { title: string; body: string }> = {
  linked: { title: "LINE とつなぎました", body: "LINE のトークに戻り、下のメニューから会計を選んでください。" },
  expired: { title: "このリンクは使えません", body: "期限（10分）が切れたか、正しくないリンクです。LINE のトークでもう一度「サイトのアカウントとつなぐ」を押してください。" },
  other_account: { title: "つなげませんでした", body: "この LINE は、別の warimeshi のアカウントとすでにつながっています。" },
  has_other_line: { title: "つなげませんでした", body: "このアカウントには、別の LINE がすでにつながっています。" },
  guest: { title: "つなげませんでした", body: "ログインせずに使っているアカウントには、LINE をつなげません。Google か LINE でログインしてから、もう一度お試しください。" },
}

// LINE の公式アカウントから開く画面。ログイン中の会員に、トークの LINE をつなぐかを確認する。
export default async function LineLinkPage({ searchParams }: { searchParams: Promise<{ t?: string; result?: string }> }) {
  if (!lineEnabled()) notFound()
  const { t, result } = await searchParams
  const done = result ? RESULTS[result] : undefined
  const token = typeof t === "string" ? t : ""
  const valid = !done && !!checkLinkToken(token)
  let user: typeof users.$inferSelect | undefined
  let providers: string[] = []
  if (valid) {
    const session = await auth()
    const userId = session?.user?.id ? await resolveDbUserId(session.user.id) : null
    if (!userId) redirect(`/auth/login?redirect=${encodeURIComponent(`/line/link?t=${token}`)}`)
    ;[user] = await db.select().from(users).where(eq(users.id, userId))
    providers = (await db.select({ provider: accounts.provider }).from(accounts).where(eq(accounts.userId, userId))).map(a => a.provider)
  }
  const message = done ?? (!valid ? RESULTS.expired : undefined)

  return (
    <main className="min-h-screen flex flex-col">
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4">
          <h1 className="text-xl font-semibold">LINE とつなぐ</h1>
        </div>
      </header>
      <div className="flex-1 container mx-auto px-4 py-6">
        <Card className="max-w-md mx-auto">
          {message ? (
            <CardHeader>
              <CardTitle>{message.title}</CardTitle>
              <CardDescription>{message.body}</CardDescription>
            </CardHeader>
          ) : (
            <>
              <CardHeader>
                <CardTitle>このアカウントを LINE とつなぎますか</CardTitle>
                <CardDescription>つなぐと、今までの会計を LINE のトークから見たり、注文を入れたりできます。あとから LINE でログインしても、同じアカウントになります。</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <dl className="space-y-1 text-sm text-muted-foreground">
                  <div className="flex gap-2"><dt className="shrink-0">ログイン中:</dt><dd className="break-all">{user?.nickname || user?.name || user?.email || "名前なし"}（{providers.length ? providers.map(p => PROVIDER_LABELS[p] ?? p).join("・") : "ゲスト"}）</dd></div>
                </dl>
                <p className="text-sm text-muted-foreground">別のアカウントにつなぐときは、<a href="/auth/logout" className="underline underline-offset-4">ログアウト</a>してから、LINE でもう一度ボタンを押してください。</p>
                <form action={linkLineAccount}>
                  <input type="hidden" name="t" value={token} />
                  <Button type="submit" className="min-h-12 w-full">つなぐ</Button>
                </form>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </main>
  )
}
