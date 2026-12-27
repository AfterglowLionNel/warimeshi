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
import { DetailDialog } from "@/components/layout/detail-dialog"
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
  const [user] = await db
    .select({
      id: users.id,
      nickname: users.nickname,
      name: users.name,
      email: users.email,
      isGuestUser: users.isGuestUser,
    })
    .from(users)
    .where(eq(users.id, userId))
  const providers = (
    await db
      .select({ provider: accounts.provider })
      .from(accounts)
      .where(eq(accounts.userId, userId))
  ).map(a => a.provider)
  const scopes = loaded ? (parseScopes(loaded.request.scope) ?? []) : []
  const redirectHost = loaded ? new URL(loaded.request.redirectUri).host : ""

  const photos = process.env.LINE_IMAGES_ENABLED === "1"
  const available = !!loaded && !!scopes.length && !!user && userAllowed(user)
  const help = (
    <Link
      href={available ? "/guide/ai#permission" : "/guide/ai#connect"}
      className={available ? "action-link" : "action-link mt-3"}
      target="_blank"
      rel="noreferrer"
    >
      {available ? "許可画面の見方" : "AIアプリのつなぎ方"}
      <span className="sr-only">（別のタブで開く）</span>
    </Link>
  )
  const account = user && (
    <div>
      <dt>アカウント</dt>
      <dd className="font-semibold">
        {user.nickname || user.name || user.email || "会員"}
        {providers.length > 0 && `（${providers.map(p => PROVIDER_LABELS[p] ?? p).join("・")}）`}
      </dd>
      {user.email && (user.nickname || user.name) && <dd className="note">{user.email}</dd>}
    </div>
  )

  return (
    <>
      <SiteHeader minimal />
      <main className="reading-width consent-page">
        {!available && <h1 className="page-title mb-4">AIアプリとの連携</h1>}
        {!loaded || !scopes.length ? (
          <>
            <p>
              この接続依頼は使えません。期限切れか、すでに処理されています。AIアプリからもう一度接続してください。
            </p>
          </>
        ) : !user || !userAllowed(user) ? (
          <>
            <p>
              このアカウントでは連携できません。利用できるアカウントでログインし直し、AIアプリからもう一度接続してください。
            </p>
            {account && <dl className="mt-4">{account}</dl>}
            <LogoutButton variant="outline" className="min-h-11" />
          </>
        ) : (
          <>
            <div className="consent-layout">
              <h1 className="page-title">
                <bdi>{loaded.client.name}</bdi> と連携しますか？
              </h1>
              <dl className="consent-identity">
                <div>
                  <dt>戻り先</dt>
                  <dd>
                    <strong>
                      <bdi dir="ltr">{redirectHost}</bdi>
                    </strong>
                  </dd>
                </div>
                {account}
              </dl>
              {loaded.client.kind === "dcr" && (
                <p className="note">
                  アプリ名は、接続を求めたアプリが名乗っている名前です。戻り先も確認してください。
                </p>
              )}
              <section className="consent-access" aria-labelledby="consent-access-title">
                <h2 className="title-2" id="consent-access-title">
                  許可する操作
                </h2>
                <p>
                  参加中のすべてのテーブルを、あなたと同じ権限で操作できるようになります。テーブルの情報はアプリの提供元に渡ります。
                </p>
                <ul className="consent-summary">
                  {scopes.map(scope => (
                    <li key={scope}>
                      {scope === "bills.read" && (
                        <>
                          <strong>閲覧</strong>
                          <span>
                            注文や精算、招待リンク、受け取り先の確認と明細の書き出し
                            {photos && "、LINEで預けた自分の写真の取得"}
                          </span>
                        </>
                      )}
                      {scope === "bills.write" && (
                        <>
                          <strong>編集</strong>
                          <span>
                            会計・参加者・全員の注文の追加、変更、削除。幹事交代、記録の共有
                            {photos && "、LINEの写真の削除"}
                          </span>
                        </>
                      )}
                      {scope === "settlement.write" && (
                        <>
                          <strong>精算</strong>
                          <span>幹事としての精算確定、支払いの記録と取り消し</span>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
                <DetailDialog label="操作の詳細を見る" title="AIアプリに許可する操作">
                  {scopes.map(scope => (
                    <div key={scope} className="mb-3">
                      <h3 className="font-semibold">{scopeTitle(scope)}</h3>
                      <p>{SCOPE_LABELS[scope]}</p>
                      {photos && scope === "bills.read" && (
                        <p>LINEで預けた自分の写真も取得できます。</p>
                      )}
                      {photos && scope === "bills.write" && (
                        <p>LINEで預けた写真の削除も含みます。</p>
                      )}
                    </div>
                  ))}
                </DetailDialog>
              </section>
              <ConsentActions requestId={requestId} />
              <div className="consent-footer">
                <p className="note">
                  {loaded.request.scope.split(/\s+/).includes("offline_access") &&
                    "許可したあとは、ログインし直さなくても連携が続きます。"}
                  連携は設定から解除できます。
                </p>
                {help}
              </div>
            </div>
          </>
        )}
        {!available && help}
      </main>
    </>
  )
}
