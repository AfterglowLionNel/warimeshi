import type { ReactNode } from "react"
import Link from "next/link"
import { BrandMark } from "./brand-mark"

const links = [
  ["/group", "グループ"], ["/taxi", "タクシー"], ["/calc", "計算"], ["/solo", "ソロ"],
  ["/guide/ai", "AI連携"], ["/menu", "メニュー"],
]

export function SiteHeader({ active, children, minimal = false, taxiHref }: {
  active?: string
  children?: ReactNode
  minimal?: boolean
  taxiHref?: string
}) {
  return <header className="masthead">
    <div className="site-width">
      <Link className="brand-link" href="/" aria-label="warimeshi ホーム"><BrandMark size={30} />warimeshi</Link>
      {!minimal && <nav aria-label="メインメニュー">
        {links.map(([href, name]) =>
          <Link key={href} href={href === "/taxi" && taxiHref ? taxiHref : href}
            aria-current={active === href ? "page" : undefined}>{name}</Link>)}
      </nav>}
      {children && <div className="mast-action">{children}</div>}
    </div>
  </header>
}
