import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { resolveDbUserId } from "@/lib/auth/permissions"
import { db } from "@/lib/db"
import { accounts, users } from "@/lib/db/schema"
import { loadAuthRequest } from "@/lib/oauth/server"
import { SCOPE_LABELS, mcpEnabled, parseScopes, userAllowed } from "@/lib/oauth/config"
import { LogoutButton } from "@/components/auth/logout-control"
import { SiteHeader } from "@/components/layout/site-header"
import { scopeTitle } from "@/lib/oauth/scope-labels"
import { privatePage } from "@/lib/page-metadata"
import { ConsentActions } from "@/components/oauth/consent-actions"

export const metadata = privatePage("AIアプリの連携を確認")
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
  const [user] = await db.select({ id: users.id, nickname: users.nickname, name: users.name, email: users.email, isGuestUser: users.isGuestUser }).from(users).where(eq(users.id, userId))
  const providers = (await db.select({ provider: accounts.provider }).from(accounts).where(eq(accounts.userId, userId))).map(a => a.provider)
  const scopes = loaded ? parseScopes(loaded.request.scope) ?? [] : []
  const redirectHost = loaded ? new URL(loaded.request.redirectUri).host : ""

  const available = !!loaded && !!scopes.length && !!user && userAllowed(user)
  const help = <Link href={available ? "/guide/ai#permission" : "/guide/ai#connect"} className="action-link mt-3 justify-self-start" target="_blank" rel="noreferrer">
    {available ? "許可画面の見方" : "AIアプリのつなぎ方"}を別のタブで開く
  </Link>
  const account = user && <div className="fine-rule py-3">
    <dt className="note">ログイン中のアカウント</dt>
    <dd className="font-semibold">
      {user.nickname || user.name || user.email || "会員"}
      {providers.length > 0 && `（${providers.map(p => PROVIDER_LABELS[p] ?? p).join("・")}）`}
    </dd>
    {user.email && <dd className="note">{user.email}</dd>}
  </div>

  return <>
    <SiteHeader minimal />
    <main className="reading-width consent-page">
      <h1 className="page-title mb-4">AIアプリとの連携</h1>
      {!loaded || !scopes.length ? <>
        <p>この接続依頼は使えません。期限切れか、すでに処理されています。AIアプリからもう一度接続してください。</p>
      </> : !user || !userAllowed(user) ? <>
        <p>このアカウントでは連携できません。利用できるアカウントでログインし直し、AIアプリからもう一度接続してください。</p>
        {account && <dl className="mt-4">{account}</dl>}
        <LogoutButton variant="outline" className="min-h-11" />
      </> : <>
        <div className="consent-layout">
          <div>
            <h2 className="title-2 mb-3"><bdi>{loaded.client.name}</bdi> に操作を許可しますか？</h2>
            <dl>
              <div className="fine-rule py-3">
                <dt className="note">連携後の戻り先</dt>
                <dd className="text-lg font-bold text-primary"><bdi dir="ltr">{redirectHost}</bdi></dd>
                {loaded.client.kind === "dcr" && <dd className="note mt-1">アプリ名は接続元が登録したものです。自分で接続を始めたアプリか、戻り先も確認してください。</dd>}
              </div>
              {account}
            </dl>
          </div>
          <div className="consent-access">
            <h2 className="title-2">許可する操作</h2>
            <p className="note mt-1">あなたの権限の範囲で、参加中のテーブルにアクセスできます。取得したデータはアプリの提供元に渡ります。</p>
            <ul className="my-4 space-y-4">
              {scopes.map(scope => <li key={scope}>
                <h3 className="font-semibold">{scopeTitle(scope)}</h3>
                <p className="note">{SCOPE_LABELS[scope]}</p>
                {process.env.LINE_IMAGES_ENABLED === "1" && scope === "bills.read" &&
                  <p className="note">LINEでwarimeshiに預けた自分の写真も取得できます。</p>}
                {process.env.LINE_IMAGES_ENABLED === "1" && scope === "bills.write" &&
                  <p className="note">LINEで預けた写真の削除も含みます。</p>}
              </li>)}
            </ul>
            <ConsentActions requestId={requestId} />
            <p className="line-note">連携は「設定」の「連携中のAIアプリ」でいつでも解除できます。</p>
          </div>
          {help}
        </div>
      </>}
      {!available && help}
    </main>
  </>
}
