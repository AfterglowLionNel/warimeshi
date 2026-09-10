import Link from "next/link"
import { ArrowRight, Calculator, Car, NotebookPen, Users } from "lucide-react"
import { JoinSection } from "./join-section"
import styles from "./landing.module.css"

export function HeroSection() {
  return (
    <section className={styles.hero} aria-labelledby="home-title">
      <div className={styles.intro}>
        <h1 id="home-title" className={styles.title}><span>注文から支払いまで、</span><span>みんなで確認できます。</span></h1>
        <p className={styles.lead}>飲み会も、帰りのタクシーも。参加者に合わせて負担額を分けられます。</p>
      </div>
      <div className={styles.primaryTools}>
        <section className={styles.groupEntry} aria-labelledby="home-group-heading">
          <div className={styles.toolHeading}><Users aria-hidden="true" size={28} /><h2 id="home-group-heading">グループで会計する</h2></div>
          <p>参加者を招待して、それぞれの注文と支払いを確認できます。</p>
          <Link href="/group" className={styles.groupAction}>グループを開く<ArrowRight aria-hidden="true" size={20} /></Link>
          <Link href="/group/create" className={styles.newGroup}>新しい会計を作る</Link>
        </section>
        <Link href="/taxi" className={styles.taxiEntry}>
          <div className={styles.toolHeading}><Car aria-hidden="true" size={28} /><h2>タクシー・代行を分ける</h2></div>
          <p>途中で降りる人がいても、乗った区間ごとに計算できます。</p>
          <span className={styles.taxiAction}>タクシーを計算する<ArrowRight aria-hidden="true" size={20} /></span>
        </Link>
      </div>
      <nav className={styles.secondaryTools} aria-label="その他の計算・記録">
        <Link href="/calc"><Calculator aria-hidden="true" size={22} /><span>金額から割り勘</span><ArrowRight aria-hidden="true" size={16} /></Link>
        <Link href="/solo"><NotebookPen aria-hidden="true" size={22} /><span>自分の注文を記録</span><ArrowRight aria-hidden="true" size={16} /></Link>
      </nav>
      <JoinSection />
    </section>
  )
}
