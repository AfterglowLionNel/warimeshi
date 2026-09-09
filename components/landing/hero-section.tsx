import Link from "next/link"
import { ArrowRight, Calculator, Car, NotebookPen, Users } from "lucide-react"
import { JoinSection } from "./join-section"
import { CALC_AMOUNT_MAX, CALC_PERSON_MIN, CALC_PERSON_MAX } from "@/lib/utils/calc-input"
import styles from "./landing.module.css"

const modes = [
  { id: "solo", icon: NotebookPen, title: "自分の注文を記録する", description: "注文の合計を確認できます。記録はこのブラウザーに保存されます。" },
  { id: "group", icon: Users, title: "みんなで注文を共有する", description: "招待した人と、注文や支払い状況を共有できます。" },
  { id: "taxi", icon: Car, title: "タクシー代を分ける", description: "途中で降りる人がいても、乗った区間で料金を分けられます。" },
]

export function HeroSection() {
  return (
    <section className={styles.hero} aria-labelledby="home-title">
      <div className={styles.intro}>
        <h1 id="home-title" className={styles.title}><span>割り勘を計算して、</span><span>結果を共有できます。</span></h1>
        <p className={styles.lead}>飲み会や旅行の会計に、無料・ログイン不要で使えます。</p>
      </div>

      <div className={styles.workspace}>
        <form action="/calc" method="get" className={styles.calculator} aria-labelledby="quick-calc-heading">
          <h2 id="quick-calc-heading"><Calculator aria-hidden="true" size={25} strokeWidth={1.8} />金額と人数で計算する</h2>
          <div className={styles.fields}>
            <div>
              <label htmlFor="home-amount">合計金額</label>
              <div className={styles.inputUnit}>
                <input id="home-amount" name="amount" type="number" inputMode="numeric" min="0" max={CALC_AMOUNT_MAX} step="1" required placeholder="例：12000" />
                <span aria-hidden="true">円</span>
              </div>
            </div>
            <div>
              <label htmlFor="home-people">人数</label>
              <div className={styles.inputUnit}>
                <input id="home-people" name="people" type="number" inputMode="numeric" min={CALC_PERSON_MIN} max={CALC_PERSON_MAX} step="1" required defaultValue="2" />
                <span aria-hidden="true">人</span>
              </div>
            </div>
          </div>
          <button type="submit" className={styles.calculateButton}>割り勘を計算する<ArrowRight aria-hidden="true" size={18} /></button>
          <p className={styles.calcNote}>名前や負担額は、計算後に調整できます。</p>
        </form>

        <nav aria-label="注文の記録・共有とタクシーの計算" className={styles.modes}>
          {modes.map(({ id, icon: Icon, title, description }) => (
            <Link key={id} href={`/${id}`} className={styles.mode} aria-labelledby={`mode-${id}`} aria-describedby={`mode-${id}-description`}>
              <Icon aria-hidden="true" size={25} strokeWidth={1.8} className={styles.modeIcon} />
              <span className={styles.modeCopy}>
                <span id={`mode-${id}`} className={styles.modeTitle}>{title}</span>
                <span id={`mode-${id}-description`} className={styles.modeDescription}>{description}</span>
              </span>
              <ArrowRight aria-hidden="true" size={17} className={styles.modeArrow} />
            </Link>
          ))}
        </nav>
      </div>
      <JoinSection />
    </section>
  )
}
