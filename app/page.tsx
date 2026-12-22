import Link from "next/link"
import { headers } from "next/headers"
import { ChevronRight, ArrowRight, UserRound } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { CalculatorArt, TableArt, TaxiArt, TicketArt } from "@/components/layout/illustrations"
import { AiEntrance, TableEntrance } from "@/components/landing/table-entrance"
import { IndexState } from "@/components/landing/index-state"
import { indexIdentity, loadTableIndex } from "@/lib/services/table-index"
import { publicPage, privatePage } from "@/lib/page-metadata"
import "./home.css"

export async function generateMetadata() {
  const { accountId, guestCookie } = await indexIdentity()
  return accountId || guestCookie ? privatePage("参加中のテーブル") :
    publicPage("/", "飲み会の割り勘・注文記録とタクシー割り勘", "注文をみんなで記録して、誰が誰にいくら払うか確認できます。途中で降りる人がいるタクシーの割り勘や、ChatGPT・Claudeを使ったレシートの読み取りにも対応。")
}

const tools = [
  { href: "/taxi", title: "タクシー割り勘", text: "降りる場所に合わせて分ける", Art: TaxiArt },
  { href: "/calc", title: "割り勘計算", text: "合計と人数から計算する", Art: CalculatorArt },
  { href: "/solo", title: "ソロ注文メモ", text: "自分の注文をこの端末に残す", Art: TicketArt },
]

export default async function HomePage() {
  const nonce = (await headers()).get("x-nonce") ?? undefined
  const { user, tables: [latest], status } = await loadTableIndex(true)
  const member = user && !user.isGuest
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": "https://warimeshi.com/#website",
        url: "https://warimeshi.com",
        name: "warimeshi",
        description: "注文の記録とグループの精算、タクシーの割り勘ができる無料アプリ",
        inLanguage: "ja",
      },
      {
        "@type": "WebApplication",
        "@id": "https://warimeshi.com/#app",
        name: "warimeshi",
        url: "https://warimeshi.com",
        applicationCategory: "UtilityApplication",
        operatingSystem: "All",
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "JPY",
        },
        description: "注文の記録とグループの精算、タクシーの割り勘ができる無料アプリ",
      },
    ],
  }


  return <>
    {!user && <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />}
    <SiteHeader>
      <Link href={member ? "/settings" : "/auth/login"}><UserRound size={17} aria-hidden />{member ? "設定" : "ログイン"}</Link>
    </SiteHeader>
    <main className="home work-width">
      <div className="home-main">
        <IndexState status={status} />
        {latest ? <>
          <div className="flex items-center justify-between gap-2">
            <span className="note">参加中のテーブル</span>
            <Link href="/group" className="action-link">すべて見る<ChevronRight size={15} /></Link>
          </div>
          <div className="last-table receipt">
            <span className="note">{latest.event_date.replaceAll("-", "/")} {latest.member_count}人</span>
            <h1 className="page-title my-1">{latest.name}</h1>
            <div className="receipt-line receipt-row"><span>注文 {latest.order_count}件</span>
              <strong className="yen">{latest.total_amount.toLocaleString("ja-JP")}<small>円</small></strong>
            </div>
          </div>
          <Link href={`/group/table/${latest.invite_token}#orders`} className="main-action w-full my-4">
            {latest.is_locked ? "会計を見る" : "注文に戻る"}<ArrowRight size={18} />
          </Link>
          <TableEntrance compact />
        </> : <>
          <div className="home-meal"><TableArt /></div>
          <h1 className="page-title">飲み会の割り勘</h1>
          <p className="home-text">注文から支払いまで、<wbr />みんなで確認できます。</p>
          <TableEntrance />
          <Link href="/group" className="plain-action home-group-link">グループ割り勘の使い方<ChevronRight size={16} /></Link>
        </>}
      </div>
      <div className="home-links">
        <AiEntrance />
        <nav aria-label="割り勘と記録">
          {tools.map(({ href, title, text, Art }) =>
            <Link href={href} key={href} className="tool-entry">
              <Art />
              <div><strong>{title}</strong><span>{text}</span></div>
              <ChevronRight size={19} aria-hidden />
            </Link>)}
        </nav>
      </div>
    </main>
  </>
}
