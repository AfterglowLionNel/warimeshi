import { publicPage } from "@/lib/page-metadata"
import "./solo.css"

export const metadata = publicPage(
  "/solo",
  "ソロ注文メモ｜自分の注文を記録",
  "自分の注文とメモをこのブラウザーに保存。品名や単価、数量を追加しながら合計を確認し、あとから履歴を開いて編集や割り勘ができます。",
)

export default function SoloLayout({ children }: { children: React.ReactNode }) {
  return children
}
