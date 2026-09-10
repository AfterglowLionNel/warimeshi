import Link from "next/link"
import { ArrowLeft, ArrowUpRight } from "lucide-react"

export const metadata = { title: "メニュー", robots: { index: false, follow: true } }

export default function MenuPage() {
  return <main className="mx-auto max-w-lg px-5 py-6">
    <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-base text-muted-foreground"><ArrowLeft aria-hidden="true" size={18} />ホームへ</Link>
    <h1 className="mt-3 text-2xl font-semibold">メニュー</h1>
    <nav aria-label="機能とアプリの案内" className="mt-6 divide-y divide-border rounded-2xl border bg-card px-4">
      {[['/group','グループの会計'],['/taxi','タクシー・代行の計算'],['/calc','金額から割り勘を計算'],['/solo','自分の注文を記録'],['/settings','アカウント設定'],['/privacy','プライバシーポリシー'],['/contact','お問い合わせ・削除依頼']].map(([href,label])=><Link key={href} href={href} className="flex min-h-14 items-center justify-between gap-4 py-3 text-base font-medium">{label}<ArrowUpRight aria-hidden="true" size={18} className="shrink-0 text-muted-foreground" /></Link>)}
    </nav>
  </main>
}
