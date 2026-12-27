import type { Metadata } from "next"
import type { ReactNode } from "react"
export const metadata: Metadata = {
  title: "会計・アカウント",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: { title: "warimeshi", description: "みんなの割り勘を計算・共有", url: "/" },
}
export default function PrivateLayout({ children }: { children: ReactNode }) {
  return children
}
