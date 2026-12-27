import type { ReactNode } from "react"
import Link from "next/link"
import { BrandMark } from "./brand-mark"
import { HeaderTools, NavigationLink } from "./header-tools"
import { mainLinks } from "./main-links"

export function SiteHeader({
  active,
  children,
  minimal = false,
  taxiHref,
}: {
  active?: string
  children?: ReactNode
  minimal?: boolean
  taxiHref?: string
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
        {!minimal && <HeaderTools active={active} />}
        {minimal && children && <div className="mast-action">{children}</div>}
      </div>
    </header>
  )
}
