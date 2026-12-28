import Link from "next/link"
import { SITE_URL } from "@/lib/site"
import { headers } from "next/headers"
import { ChevronRight, ArrowRight } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { CalculatorArt, TableArt, TaxiArt, TicketArt } from "@/components/layout/illustrations"
import { AiEntrance, TableEntrance } from "@/components/landing/table-entrance"
import { FeatureStrips } from "@/components/landing/feature-strips"
import { LineEntrance } from "@/components/landing/line-entrance"
import { IndexState } from "@/components/landing/index-state"
import { CurrentTable } from "@/components/landing/current-table"
import { AiOrderLauncher } from "@/components/group/ai-order-launcher"
import { eventLabel } from "@/lib/utils/event-label"
import { indexIdentity, loadTableIndex, getMyLatestPayment } from "@/lib/services/table-index"
import { publicPage, privatePage } from "@/lib/page-metadata"
import "./home.css"

export async function generateMetadata() {
  const { accountId, guestCookie } = await indexIdentity()
  return accountId || guestCookie
    ? privatePage("ホーム")
    : publicPage(
        "/",
        "飲み会の割り勘・注文記録とタクシー割り勘",
        "注文をみんなで記録して、誰が誰にいくら払うか確認できます。途中で降りる人がいるタクシーの割り勘や、ChatGPT・Claudeを使ったレシートの読み取りにも対応。",
      )
}

const tools = [
  { href: "/taxi", title: "タクシー割り勘", text: "降りる場所に合わせて分ける", Art: TaxiArt },
  { href: "/calc", title: "割り勘計算", text: "合計と人数から計算する", Art: CalculatorArt },
  { href: "/solo", title: "ソロ注文メモ", text: "自分の注文をこの端末に残す", Art: TicketArt },
]

export default async function HomePage() {
  const nonce = (await headers()).get("x-nonce") ?? undefined
  const {
    user,
    tables: [latest],
    status,
  } = await loadTableIndex(true)
  const member = user && !user.isGuest
  const payment = latest && user ? await getMyLatestPayment(user.id, latest.id) : null
  const start = (
    <div className="home-main home-start">
      <div className="home-intro">
        <h1 className="page-title">飲み会の割り勘</h1>
        <p className="home-text">
          注文から支払いまで、
          <wbr />
          みんなで確認できます。
        </p>
      </div>
      <div className="home-scene">
        <FeatureStrips />
        <TableArt />
      </div>
      <TableEntrance />
    </div>
  )
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": SITE_URL + "/#website",
        url: SITE_URL,
        name: "warimeshi",
        description: "注文の記録とグループの精算、タクシーの割り勘ができる無料アプリ",
        inLanguage: "ja",
      },
      {
        "@type": "WebApplication",
        "@id": SITE_URL + "/#app",
        name: "warimeshi",
        url: SITE_URL,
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

  return (
    <>
      {!user && (
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      <SiteHeader />
      <main className="home work-width">
        <IndexState status={status} />
        {latest ? (
          <CurrentTable
            key={latest.id + latest.admission_ends_at}
            closesAt={latest.admission_ends_at}
            fallback={start}
          >
            <div className="home-main home-resume">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="note">開催中のテーブル</span>
                  <Link href="/group" className="action-link">
                    すべて見る
                    <ChevronRight size={15} />
                  </Link>
                </div>
                <div className="last-table receipt">
                  <span className="note">
                    {eventLabel(latest.event_date)} ・ {latest.member_count}人
                  </span>
                  <h1 className="page-title my-1">{latest.name}</h1>
                  <div className="receipt-line receipt-row">
                    <span>{payment?.label ?? `注文 ${latest.order_count}件の合計`}</span>
                    <strong className="yen">
                      {(payment?.amount ?? latest.total_amount).toLocaleString("ja-JP")}
                      <small>円</small>
                    </strong>
                  </div>
                </div>
              </div>
              <div className="resume-actions">
                <Link
                  href={`/group/table/${latest.invite_token}#${payment ? "checkout" : "orders"}`}
                  className="main-action w-full mt-4 mb-1"
                >
                  {payment ? "お会計を見る" : "注文を続ける"}
                  <ArrowRight size={18} />
                </Link>
                <AiOrderLauncher
                  table={latest.name}
                  date={latest.event_date}
                  guest={!member}
                  className="action-link mb-1"
                />
                <TableEntrance compact />
              </div>
            </div>
          </CurrentTable>
        ) : (
          start
        )}
        <div className="home-links">
          <div className="home-cards">
            <AiEntrance />
            <LineEntrance />
          </div>
          <nav aria-label="割り勘と記録">
            {tools.map(({ href, title, text, Art }) => (
              <Link href={href} key={href} className="tool-entry">
                <Art />
                <div>
                  <strong>{title}</strong>
                  <span>{text}</span>
                </div>
                <ChevronRight size={19} aria-hidden />
              </Link>
            ))}
          </nav>
          <Link href="/guide" className="plain-action home-group-link">
            使い方を見る
            <ChevronRight size={16} />
          </Link>
        </div>
      </main>
    </>
  )
}
