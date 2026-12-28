import type { ReactNode } from "react"
import Link from "next/link"
import type { Help } from "@/components/guide/help-dialog"
import { BrandMark } from "./brand-mark"
import { HeaderTools, NavigationLink } from "./header-tools"
import { mainLinks } from "./main-links"

export function SiteHeader({
  active,
  children,
  minimal = false,
  taxiHref,
  help,
}: {
  active?: string
  children?: ReactNode
  minimal?: boolean
  taxiHref?: string
  /** この画面の使い方。渡すと、「ヘルプ」が別のページへ移らずに、この画面の上に開く。 */
  help?: Help
}) {
  return (
    <header className="masthead">
      <div className="site-width">
        <Link className="brand-link" href="/" aria-label="warimeshi ホーム">
          <BrandMark size={30} />
          warimeshi
        </Link>
        {!minimal && (
          <nav aria-label="メインメニュー">
            {mainLinks.map(({ href, label }) => (
              <NavigationLink
                key={href}
                href={href === "/taxi" && taxiHref ? taxiHref : href}
                active={active === href}
              >
                {label}
              </NavigationLink>
            ))}
          </nav>
        )}
        {!minimal && <HeaderTools active={active} help={help} />}
        {minimal && children && <div className="mast-action">{children}</div>}
      </div>
    </header>
  )
}
