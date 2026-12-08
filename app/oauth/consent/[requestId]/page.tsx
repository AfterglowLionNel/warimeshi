import { notFound, redirect } from "next/navigation"
import { eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { resolveDbUserId } from "@/lib/auth/permissions"
import { db } from "@/lib/db"
import { accounts, users } from "@/lib/db/schema"
import { loadAuthRequest } from "@/lib/oauth/server"
import { SCOPE_LABELS, mcpEnabled, parseScopes, userAllowed } from "@/lib/oauth/config"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ConsentActions } from "@/components/oauth/consent-actions"

export const metadata = { title: "AI アプリとの連携", robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

const PROVIDER_LABELS: Record<string, string> = { google: "Google", line: "LINE" }

// AI アプリ（Claude・ChatGPT など）に warimeshi の操作を許可するかを、ログイン中の会員に確認する画面。
export default async function ConsentPage({ params }: { params: Promise<{ requestId: string }> }) {
  if (!mcpEnabled()) notFound()
  const { requestId } = await params
  if (!/^[0-9a-f-]{36}$/.test(requestId)) notFound()
  const session = await auth()
  const userId = session?.user?.id ? await resolveDbUserId(session.user.id) : null
  if (!userId) redirect(`/auth/login?redirect=/oauth/consent/${requestId}`)
  const loaded = await loadAuthRequest(requestId)
  const [user] = await db.select().from(users).where(eq(users.id, userId))
  const providers = (await db.select({ provider: accounts.provider }).from(accounts).where(eq(accounts.userId, userId))).map(a => a.provider)
  const scopes = loaded ? parseScopes(loaded.request.scope) ?? [] : []
  const redirectHost = loaded ? new URL(loaded.request.redirectUri).host : ""

  return (
    <main className="min-h-screen flex flex-col">
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4">
          <h1 className="text-xl font-semibold">AI アプリとの連携</h1>
        </div>
      </header>
      <div className="flex-1 container mx-auto px-4 py-6">
        <Card className="max-w-md mx-auto">
          {!loaded ? (
            <CardHeader>
              <CardTitle>この依頼は使えません</CardTitle>
              <CardDescription>期限が切れたか、すでに処理されています。AI アプリからもう一度接続してください。</CardDescription>
            </CardHeader>
          ) : !user || !userAllowed(user) ? (
            <CardHeader>
              <CardTitle>このアカウントでは連携できません</CardTitle>
              <CardDescription>AI アプリとの連携は、いまは限られたアカウントだけで使えます。</CardDescription>
              {user && (
                <div className="space-y-3 pt-2 text-sm">
                  <p className="break-all">ログイン中: {user.nickname || user.name || "名前なし"}（{providers.length ? providers.map(p => PROVIDER_LABELS[p] ?? p).join("・") : "ゲスト"}{user.email ? `、${user.email}` : ""}）</p>
                  <p className="text-muted-foreground">別のアカウントで使う場合は、ログアウトして使えるアカウントでログインし直してから、AI アプリでもう一度「接続」を押してください。</p>
                  <a href="/auth/logout" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">ログアウトする</a>
                </div>
              )}
            </CardHeader>
          ) : (
            <>
              <CardHeader>
                <CardTitle>{loaded.client.name} に warimeshi の操作を許可しますか</CardTitle>
                <CardDescription>
                  許可すると、このアプリがあなたの代わりに次のことを行えます。アプリが受け取った内容（会計名・参加者の表示名・品名・金額など）は、そのアプリの提供元に送られます。
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <ul className="list-disc space-y-1.5 pl-5 text-sm">
                  {scopes.map(scope => <li key={scope}>{SCOPE_LABELS[scope]}</li>)}
                </ul>
                <dl className="space-y-1 text-sm text-muted-foreground">
                  <div className="flex gap-2"><dt className="shrink-0">ログイン中:</dt><dd className="break-all">{user.nickname || user.name || user.email}</dd></div>
                  <div className="flex gap-2"><dt className="shrink-0">戻り先:</dt><dd className="break-all">{redirectHost}</dd></div>
                </dl>
                <p className="text-sm text-muted-foreground">注文の登録や精算の確定は、アプリが内容を見せてあなたが了承したあとに行う決まりです。連携は設定画面からいつでも解除できます。</p>
                <ConsentActions requestId={requestId} />
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </main>
  )
}
