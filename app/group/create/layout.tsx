import { privatePage } from "@/lib/page-metadata"

export const metadata = privatePage("テーブルを作る")
export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
