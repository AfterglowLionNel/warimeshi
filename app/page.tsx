import { publicMetadata } from "@/lib/site"
import Link from "next/link"
import { auth } from "@/lib/auth"
import { HeroSection } from "@/components/landing/hero-section"
import { JoinSection } from "@/components/landing/join-section"
import { FeaturesSection } from "@/components/landing/features-section"
import { FaqSection } from "@/components/landing/faq-section"
import { BrandMark } from "@/components/layout/brand-mark"
import { AccountMenu } from "@/components/layout/account-menu"

const HOME_FAQ_ITEMS = [
  { question: "ログインや料金は必要ですか？", answer: "かんたん計算・ソロ・タクシー計算はログイン不要で無料です。グループもゲストで利用できます。ログインすると、別の端末から同じアカウントの会計を確認できます。" },
  { question: "割り切れない端数はどうなりますか？", answer: "均等割りは1円ずつ配分し、負担額の合計を元の金額に合わせます。3,200円を3人で分ける場合は、1,067円が2人、1,066円が1人です。" },
  { question: "途中でタクシーを降りる人がいる場合は？", answer: "タクシー計算の「区間別」で、区間ごとの距離と降りる人数を入力します。その区間に乗っている人で料金を分けます。距離からの料金は設定に基づく目安です。実際の支払いにはメーター総額を入力できます。" },
  { question: "ゲストの記録は、あとから見られますか？", answer: "同じブラウザーのゲスト情報が有効な間は確認できます。認証の有効期限は30日です。Cookieや端末の保存情報を削除すると、ゲストの会計へ戻れなくなることがあります。別の端末でも使う場合は、ログインしてゲストの記録を引き継いでください。" },
  { question: "お楽しみ調整は必須ですか？", answer: "任意です。通常の均等割りや傾斜配分だけでも使えます。ルーレットで負担を変える場合は、参加者と確認してから会計を更新してください。" },
]

export const metadata = publicMetadata("/", "飲み会・旅行の割り勘計算", "金額と人数のかんたん計算、注文の記録、グループ共有、タクシーの区間別計算。使い方に合わせて割り勘を計算・共有できる無料アプリです。")

export const dynamic = "force-dynamic"

export default async function HomePage() {
  const session = await auth()

  return (
    <main className="min-h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-[var(--wm-line)] bg-background/85 backdrop-blur-md">
        <div className="container mx-auto flex items-center justify-between px-5 py-3.5">
          <Link href="/" className="flex items-center gap-2 text-foreground">
            <BrandMark />
            <span style={{ fontFamily: "var(--font-inter)", fontWeight: 700, fontSize: 17, letterSpacing: "-0.01em" }}>
              warimeshi
            </span>
          </Link>
          <AccountMenu session={session} />
        </div>
      </header>

      <HeroSection />
      <JoinSection />
      <FeaturesSection />
      <FaqSection items={[...HOME_FAQ_ITEMS]} />


    </main>
  )
}
