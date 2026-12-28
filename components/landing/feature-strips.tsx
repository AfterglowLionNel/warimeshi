import Link from "next/link"

// 2枚目と5枚目の下にはジョッキの絵が重なるので、短い言葉を置く。
const features = [
  { href: "/guide/ai", lead: "AI", text: "で注文を登録" },
  { href: "/guide#group", text: "友だちを招待" },
  { href: "/guide#group", text: "メニューから注文" },
  { href: "/guide#line", text: "LINEで注文" },
  { href: "/calc", text: "割り勘を計算" },
  { href: "/taxi", text: "タクシーも公平に" },
]

/** できることを、店の壁に貼る品書きのように、縦書きの短冊で並べる。 */
export function FeatureStrips() {
  return (
    <ul className="feature-strips" aria-label="warimeshiでできること">
      {features.map(({ href, lead, text }) => (
        <li key={text}>
          {/* Safariは、縦書きの中で横に並べた文字を、読み上げ用の名前に入れない。 */}
          <Link href={href} aria-label={lead && lead + text}>
            <span>
              {lead && <span>{lead}</span>}
              {text}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
