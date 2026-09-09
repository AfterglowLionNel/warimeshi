import Link from "next/link"
import styles from "./landing.module.css"

const steps = [
  ["注文を入力します", "テーブルを作って招待すると、それぞれの端末から注文を追加できます。"],
  ["分け方を決めます", "均等に割るほか、人によって負担額を変えられます。立て替える人も指定できます。"],
  ["支払いを確認します", "一人ずつの支払額を共有できます。支払いが済んだら、その記録も残せます。"],
]

export function FeaturesSection() {
  return (
    <section className={styles.features} aria-labelledby="how-heading">
      <h2 id="how-heading">グループでは、注文から<br className={styles.desktopBreak} />支払いまで確認できます。</h2>
      <div>
        <ol className={styles.steps}>
          {steps.map(([title, text]) => (
            <li key={title}><h3>{title}</h3><p>{text}</p></li>
          ))}
        </ol>
        <p className={styles.storageNote}>グループの記録は参加者で共有されます。自分だけで使うソロの記録は、このブラウザーに保存されます。<Link href="/privacy">保存について確認する</Link></p>
      </div>
    </section>
  )
}
