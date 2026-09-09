import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { JoinSection } from "./join-section"
import styles from "./landing.module.css"

const modes = [
  { href: "/solo", title: "自分の注文を記録する", description: "商品名・金額・数量を入力して、注文の合計を確認できます。記録はこのブラウザーに保存されます。" },
  { href: "/group", title: "みんなで注文を共有する", description: "招待した人と同じ注文を確認し、割り勘や支払い状況を共有できます。" },
  { href: "/taxi", title: "タクシー代を分ける", description: "途中で降りる人がいる場合も、乗った区間に合わせて料金を分けられます。" },
]

export function HeroSection() {
  return (
    <section className={styles.hero} aria-labelledby="home-title">
      <div className={styles.heroGrid}>
        <div className={styles.intro}>
          <h1 id="home-title" className={styles.title}>
            <span>割り勘を計算して、</span><span>結果を共有できます。</span>
          </h1>
          <p className={styles.lead}>金額と人数を入力すると、一人ずつの支払額がわかります。注文の記録や、タクシー代の割り勘にも使えます。</p>
          <Link href="/calc" className={styles.primaryLink}>
            金額と人数で計算する<ArrowRight aria-hidden="true" size={21} />
          </Link>
          <p className={styles.startNote}>無料で使えます。ログインやインストールは不要です。</p>
        </div>
        <nav aria-label="使い方から選ぶ" className={styles.modes}>
          {modes.map(mode => (
            <Link key={mode.href} href={mode.href} className={styles.mode}>
              <span className={styles.modeTitle}>{mode.title}<ArrowRight aria-hidden="true" size={20} /></span>
              <span className={styles.modeDescription}>{mode.description}</span>
            </Link>
          ))}
        </nav>
        <JoinSection />
        <figure className={styles.receipt}>
          <figcaption className={styles.receiptCaption}><span>金曜のごはん会</span><span>計算例</span></figcaption>
          <p className={styles.receiptLabel}>3人で分ける合計</p>
          <p className={`wm-num ${styles.receiptTotal}`}>¥3,200</p>
          <dl className={styles.shares}>
            {[["たろう", "1,067"], ["はなこ", "1,067"], ["みき", "1,066"]].map(([name, amount]) => (
              <div key={name}><dt>{name}</dt><dd className="wm-num">¥{amount}</dd></div>
            ))}
          </dl>
          <p className={styles.receiptNote}>合計が3,200円になるように、端数は1円ずつ分けます。</p>
        </figure>
      </div>
    </section>
  )
}
