"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

export function SiteFooter() {
  const pathname = usePathname() ?? "/"
  if (/^\/(calc|taxi|solo|group|auth|oauth|liff|line|record)(\/|$)/.test(pathname)) return null
  return <footer className="site-footer site-width">
    <Link className="font-semibold text-foreground" href="/">warimeshi</Link>
    <nav aria-label="運営情報">
      <Link href="/guide">使い方</Link>
      <Link href="/privacy">プライバシー</Link>
      <Link href="/contact">お問い合わせ・削除依頼</Link>
    </nav>
  </footer>
}
