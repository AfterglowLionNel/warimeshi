"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

export function SiteFooter() {
  const pathname = usePathname() ?? "/"
  if (/^\/(calc|taxi|solo|group)(\/|$)/.test(pathname)) return null
  return <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-[var(--wm-line)] px-5 py-7 text-sm text-muted-foreground">
    <Link className="font-semibold text-foreground" href="/">warimeshi</Link>
    <nav aria-label="運営情報" className="flex flex-wrap gap-x-6 gap-y-3"><Link className="underline underline-offset-4" href="/guide">使い方</Link><Link className="underline underline-offset-4" href="/privacy">プライバシー</Link><Link className="underline underline-offset-4" href="/contact">お問い合わせ・削除依頼</Link></nav>
  </footer>
}
