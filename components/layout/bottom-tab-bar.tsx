"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Utensils, MessagesSquare, Calculator, CarTaxiFront, Menu } from "lucide-react"

const tabs = [
  { label: "グループ", href: "/group", icon: Utensils },
  { label: "タクシー", href: "/taxi", icon: CarTaxiFront },
  { label: "AIで記録", href: "/guide/ai", icon: MessagesSquare },
  { label: "計算", href: "/calc", icon: Calculator },
  { label: "その他", href: "/menu", icon: Menu },
]

export function BottomTabBar() {
  const pathname = usePathname() ?? "/"
  if (/^\/(auth|oauth|line|liff|record)(\/|$)/.test(pathname)) return null
  if (/^\/solo\/(?!history$)[^/]+$/.test(pathname)) return null
  if (/^\/group\/table\/[^/]+$/.test(pathname)) return null
  const groupTaxi = /^\/group\/table\/[^/]+\/taxi$/.test(pathname)
  const activePath = groupTaxi ? "/taxi" : pathname === "/guide/ai" ? pathname
    : /^\/(settings|privacy|contact|guide|solo)(\/|$)/.test(pathname) ? "/menu" : pathname
  return (
    <nav className="mobile-tabs" aria-label="メインメニュー">
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = activePath === href || activePath.startsWith(href + "/")
        return <Link key={href} href={href === "/taxi" && groupTaxi ? pathname : href}
          aria-current={active ? "page" : undefined}>
          <Icon aria-hidden="true" size={21} strokeWidth={active ? 2.3 : 1.8} />
          {label}
        </Link>
      })}
    </nav>
  )
}
