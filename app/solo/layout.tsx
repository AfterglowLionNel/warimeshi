import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "ソロ注文メモ",
  description: "登録不要で注文とメモをこのブラウザーに保存し、合計金額を確認できます。",
  alternates: { canonical: "/solo" },
  openGraph: { title: "ソロ注文メモ", url: "/solo", images: [{ url: "/opengraph-image", width: 1200, height: 630 }] },
}

export default function SoloLayout({ children }: { children: React.ReactNode }) { return children }
