import Link from "next/link"
import { SiteHeader } from "@/components/layout/site-header"
import { privatePage } from "@/lib/page-metadata"

export const metadata = privatePage("ページが見つかりません")

export default function NotFound() {
  return (
    <>
      <SiteHeader minimal />
      <main className="reading-width">
        <h1 className="page-title">ページが見つかりません</h1>
        <p className="my-4">
          URLを確認してください。招待や会計のリンクを開けない場合は、幹事に最新のリンクを送ってもらってください。
        </p>
        <div className="grid gap-3">
          <Link href="/group" className="main-action">
            テーブル一覧を開く
          </Link>
          <Link href="/" className="outline-action">
            ホームに戻る
          </Link>
        </div>
      </main>
    </>
  )
}
