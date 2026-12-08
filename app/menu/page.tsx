import Link from "next/link"
export const metadata = { title: "メニュー", alternates: { canonical: "/menu" } }
export default function MenuPage() {
  return <main className="mx-auto max-w-lg p-6"><h1 className="text-2xl font-bold">メニュー</h1><nav aria-label="各種案内" className="mt-4 flex flex-col gap-5"><Link href="/settings">アカウント設定</Link><Link href="/privacy">データの取り扱い</Link><Link href="/contact">お問い合わせ・訂正／削除依頼</Link><Link href="/">ホームへ戻る</Link></nav></main>
}
