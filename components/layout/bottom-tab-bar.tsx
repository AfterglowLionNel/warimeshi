"use client"

import { NavigationLink } from "./header-tools"
import { usePathname } from "next/navigation"
import { mainLinks } from "./main-links"

export function BottomTabBar() {
  const pathname = usePathname() ?? "/"
  if (/^\/(auth|oauth|line|liff|record)(\/|$)/.test(pathname)) return null
  if (/^\/solo\/(?!history$)[^/]+$/.test(pathname)) return null
  if (/^\/group\/table\/[^/]+$/.test(pathname)) return null
  const groupTaxi = /^\/group\/table\/[^/]+\/taxi$/.test(pathname)
  const activePath = groupTaxi
    ? "/taxi"
    : /^\/(settings|privacy|contact|guide)(\/|$)/.test(pathname)
      ? "/menu"
      : pathname
  return (
    <nav className="mobile-tabs" aria-label="メインメニュー">
      {mainLinks.map(({ href, label, icon: Icon }) => {
        const active = activePath === href || activePath.startsWith(href + "/")
        return (
          <NavigationLink
            key={href}
            href={href === "/taxi" && groupTaxi ? pathname : href}
            active={active}
          >
            <Icon aria-hidden="true" size={21} strokeWidth={active ? 2.3 : 1.8} />
            {label}
          </NavigationLink>
        )
      })}
    </nav>
  )
}
