import Link from "next/link"
import styles from "./landing.module.css"

export function FeaturesSection() {
  return (
    <section className={styles.features} aria-labelledby="how-heading">
      <h2 id="how-heading">注文から支払いまで確認できます。</h2>
      <div>
        <p>グループを作って招待すると、それぞれの端末から注文を追加できます。均等に割ったり、人によって負担額を変えたりして、一人ずつの支払いを記録できます。</p>
        <p className={styles.storageNote}>グループの記録は参加者で共有されます。自分だけで使うソロの記録は、このブラウザーに保存されます。<Link href="/privacy">保存について確認する</Link></p>
      </div>
    </section>
  )
}
