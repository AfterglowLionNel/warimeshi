import { publicMetadata } from "@/lib/site"
import Link from "next/link"
import { auth } from "@/lib/auth"
import { HeroSection } from "@/components/landing/hero-section"
import { FeaturesSection } from "@/components/landing/features-section"
import { FaqSection } from "@/components/landing/faq-section"
import { BrandMark } from "@/components/layout/brand-mark"
import { AccountMenu } from "@/components/layout/account-menu"
import styles from "@/components/landing/landing.module.css"

const HOME_FAQ_ITEMS = [
  { question: "無料で使えますか？", answer: "はい。割り勘の計算、注文の記録、グループでの共有を無料で使えます。ログインせずに始められます。グループの会計を別の端末でも確認したい場合は、ログインしてください。" },
  { question: "割り切れない端数はどうなりますか？", answer: "端数を1円ずつ分けて、全員の支払額の合計を元の金額に合わせます。3,200円を3人で均等に割る場合は、1,067円が2人、1,066円が1人になります。" },
  { question: "タクシーを途中で降りる人がいても使えますか？", answer: "はい。「途中で降りる」で、区間ごとの距離と降りる人数を入力すると、その区間に乗っていた人で料金を分けられます。距離から計算する料金は目安です。実際に支払うメーターの総額も入力できます。" },
  { question: "記録はあとから見返せますか？", answer: "ソロの記録は、保存したブラウザーで見返せます。グループのゲスト利用では、同じブラウザーのゲスト情報が有効な間は確認できます。ゲスト認証の有効期限は30日です。Cookieや保存情報を削除すると記録に戻れなくなることがあるため、グループの記録を別の端末でも使う場合は、ログインして引き継いでください。" },
  { question: "ルーレットを使わずに割り勘できますか？", answer: "はい。均等に割ったり、人によって負担額を変えたりするだけでも使えます。ルーレットは任意の機能です。使う場合は、参加者と確認してから会計を更新してください。" },
]

export const metadata = publicMetadata("/", "飲み会・旅行の割り勘計算", "金額と人数のかんたん計算、注文の記録、グループ共有、タクシーの区間別計算。使い方に合わせて割り勘を計算・共有できる無料アプリです。")

export const dynamic = "force-dynamic"

export default async function HomePage() {
  const session = await auth()

  return (
    <main className="min-h-screen flex flex-col bg-background">
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brand}>
            <BrandMark />
            <span>warimeshi</span>
          </Link>
          <AccountMenu session={session} />
        </div>
      </header>

      <HeroSection />
      <FeaturesSection />
      <FaqSection items={[...HOME_FAQ_ITEMS]} className={styles.faq} />


    </main>
  )
}
