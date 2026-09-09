import { publicMetadata } from "@/lib/site"
import type { ReactNode } from "react"

export const metadata = publicMetadata("/solo", "自分の注文を記録する", "注文とメモをこのブラウザーに保存し、人数で割り勘を計算。保存した会計は履歴から再開できます。ログイン不要。")

export default function SoloLayout({ children }: { children: ReactNode }) {
  return children
}
