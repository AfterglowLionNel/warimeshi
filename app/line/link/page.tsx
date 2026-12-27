import { notFound, redirect } from "next/navigation"
import { eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { resolveDbUserId } from "@/lib/auth/permissions"
import { db } from "@/lib/db"
import { accounts, users } from "@/lib/db/schema"
import { lineChatUrl, lineEnabled, lineSendUrl } from "@/lib/line/config"
import { checkLinkToken, findUserByLine, issueConfirmText } from "@/lib/line/identity"
import { mergeSummary, type MergeSummary } from "@/lib/services/account-merge"
import Link from "next/link"
import { SiteHeader } from "@/components/layout/site-header"
import { TicketArt } from "@/components/layout/illustrations"
import { LogoutButton } from "@/components/auth/logout-control"
import { privatePage } from "@/lib/page-metadata"

export const metadata = privatePage("LINEにテーブルを表示")
export const dynamic = "force-dynamic"

const PROVIDER_LABELS: Record<string, string> = { google: "Google", line: "LINE" }

const EXPIRED = {
  title: "リンクが無効です",
  body: "このリンクは発行から10分間有効です。LINEのトークでもう一度「テーブルを表示」を押してください。",
}
const GUEST = {
  title: "LINEへの接続エラー",
  body: "ゲストで参加したブラウザーでログインし、設定から記録を引き継いでください。",
}
const UNAVAILABLE = {
  title: "LINEへの接続エラー",
  body: "LINEの準備ができていません。しばらくしてから、もう一度お試しください。",
}

// LINEの公式アカウントから開く画面。ここではつながない。ログインした人が、確認の文を LINEのトークから送ると、
// トーク側で確かめてからつなぐ。リンクを別の人に開かせても、その人の LINE からは確定できない。
export default async function LineLinkPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string }>
}) {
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
    providers = (
      await db
        .select({ provider: accounts.provider })
        .from(accounts)
        .where(eq(accounts.userId, userId))
    ).map(a => a.provider)
    const linked = await findUserByLine(lineUserId)
    if (linked && linked.id !== userId) merge = await mergeSummary(linked.id)
    sendUrl = lineSendUrl(issueConfirmText(userId, lineUserId))
  }
  const message = !lineUserId
    ? EXPIRED
    : user?.isGuestUser
      ? GUEST
      : !sendUrl
        ? UNAVAILABLE
        : undefined

  const chat = lineChatUrl()
  return (
    <>
      <SiteHeader minimal />
      <main className="reading-width">
        <div className="page-heading">
          <h1>{message?.title ?? "LINEにも表示"}</h1>
          <TicketArt />
        </div>
        {message ? (
          <>
            <p>{message.body}</p>
            {message === GUEST && (
              <Link href="/settings#guest" className="action-link">
                ゲストの記録を引き継ぐ
              </Link>
            )}
            {chat && (
              <a href={chat} className="main-action w-full mt-6" rel="noreferrer">
                LINEに戻る
              </a>
            )}
            <Link href="/guide#line" className="outline-action w-full mt-3">
              LINEで使う手順を見る
            </Link>
          </>
        ) : (
          <>
            <div className="receipt">
              <p className="note">ログイン中のアカウント</p>
              <strong className="title-2 break-all">
                {user?.nickname || user?.name || user?.email || "名前なし"}
              </strong>
              {providers.length > 0 && (
                <p className="line-note">
                  {providers.map(p => PROVIDER_LABELS[p] ?? p).join("・")}
                </p>
              )}
            </div>
            {merge && (
              <div className="mt-6">
                <h2 className="title-2">以前のLINEアカウントと統合します</h2>
                <p>
                  以前のテーブル{merge.tableCount}
                  件と連携中のアプリも、上のアカウントに移ります。統合は取り消せません。
                </p>
              </div>
            )}
            <p className="mt-6">
              このアカウントのテーブルをLINEでも開けます。トークで入力済みの文をそのまま送信し、届いた確認画面で「表示する」を押してください。
            </p>
            <a className="main-action w-full mt-4" href={sendUrl!} rel="noreferrer">
              LINEにも表示する
            </a>
            <section className="fine-rule mt-7 pt-5">
              <h2 className="font-semibold">別のアカウントを使うには</h2>
              <p className="line-note mb-3">
                ログアウトしてから、LINEのトークでもう一度「テーブルを表示」を押してください。
              </p>
              <LogoutButton variant="outline" className="min-h-11" />
            </section>
          </>
        )}
        <Link className="action-link mt-4" href="/group">
          テーブル一覧に戻る
        </Link>
      </main>
    </>
  )
}
