"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Utensils, ReceiptText, Calculator, CarTaxiFront, Menu } from "lucide-react"

const tabs = [
  { label: "グループ", href: "/group", icon: Utensils },
  { label: "タクシー", href: "/taxi", icon: CarTaxiFront },
  { label: "計算", href: "/calc", icon: Calculator },
  { label: "ソロ", href: "/solo", icon: ReceiptText },
  { label: "メニュー", href: "/menu", icon: Menu },
]

export function BottomTabBar() {
  const pathname = usePathname() ?? "/"
  if (/^\/(auth|oauth|line|liff|record)(\/|$)/.test(pathname)) return null
  const groupTaxi = /^\/group\/table\/[^/]+\/taxi$/.test(pathname)
  const activePath = groupTaxi ? "/taxi"
    : /^\/(settings|privacy|contact|guide)(\/|$)/.test(pathname) ? "/menu" : pathname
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
