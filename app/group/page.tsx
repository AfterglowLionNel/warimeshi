import { Suspense } from "react"
import TableIndexLoading from "@/components/group/table-index-loading"
import Link from "next/link"
import { ArrowRight, UserRound } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { CheersArt } from "@/components/layout/illustrations"
import { AiEntrance, TableEntrance } from "@/components/landing/table-entrance"
import { IndexState } from "@/components/landing/index-state"
import { GroupPageClient, EndGuest } from "@/components/group/group-page-client"
import { indexIdentity, loadTableIndex } from "@/lib/services/table-index"
import { privatePage, publicPage } from "@/lib/page-metadata"
import "./group.css"

export async function generateMetadata() {
  const { accountId, guestCookie } = await indexIdentity()
  return accountId || guestCookie ? privatePage("テーブル一覧")
    : publicPage("/group", "グループ割り勘と注文記録",
      "招待リンクやQRコードで集まり、飲み会の注文をみんなで記録。均等割り、負担額の調整、複数人の立て替えに対応し、支払いの残りまで確認できます。")
}

type Params = { searchParams: Promise<{ error?: string }> }

export default async function GroupPage(props: Params) {
  const { accountId, guestCookie } = await indexIdentity()
  // The public guide should be readable before React can replace a streamed fallback.
  if (!accountId && !guestCookie) return <TableIndex {...props} />
  return <Suspense fallback={<TableIndexLoading />}><TableIndex {...props} /></Suspense>
}

async function TableIndex({ searchParams }: Params) {
  const { user, tables, status } = await loadTableIndex()
  const error = (await searchParams).error
  const member = user && !user.isGuest
  return <>
    <SiteHeader active="/group">
      <Link href={member ? "/settings" : "/auth/login?redirect=/group"}><UserRound size={17} aria-hidden />{member ? "設定" : "ログイン"}</Link>
    </SiteHeader>
    <main className="work-width group-index">
      <div>
        <IndexState status={status} />
        {error === "table_not_found" && <p className="form-error" role="alert">テーブルが見つかりません。幹事に最新の招待リンクを確認してください。</p>}
        <div className="page-heading">
          <h1>{user ? "テーブル一覧" : "グループ割り勘"}</h1>
          <CheersArt />
        </div>
        {status === "public" && <p className="mb-5">テーブルを作って、みんなで注文を記録します。招待された人はリンクかQRコードで参加できます。</p>}
        {status === "ready" && !tables.length && <p className="note mb-5">参加中のテーブルはありません。テーブルを作るか、招待から参加してください。</p>}
        <TableEntrance />
        {user ? <GroupPageClient tables={tables} /> : <section className="first-steps">
          <h2 className="title-2">お会計までの流れ</h2>
          <ol>
            <li><strong>みんなを招待</strong><span>会の名前と日付を入れ、招待リンクを送ります。ログインなしでも始められます。</span></li>
            <li><strong>頼んだものを記録</strong><span>各自で入力したり、1品を選んだ人同士で分けたりできます。</span></li>
            <li><strong>支払い先と金額を確認</strong><span>立て替えた人と割り方を決めます。支払いを済ませたらチェックを付けます。</span></li>
          </ol>
        </section>}
      </div>
      <aside>
        <AiEntrance />
        <Link href="/guide#group" className="action-link my-2">注文とお会計の使い方<ArrowRight size={16} aria-hidden /></Link>
        {user ? <div className="fine-rule py-4">
          <h2 className="font-semibold">{user.nickname || user.email || (member ? "会員" : "ゲスト")}{user.isGuest && "（ゲスト）"}</h2>
          {user.isGuest ? <>
            <p className="line-note">別の端末でも使うには、ログイン後に設定で記録を引き継いでください。</p>
            <div className="flex flex-wrap gap-x-4">
              <Link className="action-link" href="/auth/login?redirect=%2Fsettings%23guest">ログインして引き継ぐ</Link>
              <EndGuest />
            </div>
          </> : <Link href="/settings" className="plain-action">設定とログアウト<ArrowRight size={15} aria-hidden /></Link>}
        </div> : <div className="fine-rule py-4">
          <h2 className="font-semibold">以前のテーブルを開く</h2>
          <p className="line-note">いつも使うアカウントでログインしてください。</p>
          <Link className="action-link" href="/auth/login?redirect=/group">ログイン<ArrowRight size={16} aria-hidden /></Link>
        </div>}
      </aside>
    </main>
  </>
}
