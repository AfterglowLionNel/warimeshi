import Link from "next/link"
import { SiteHeader } from "@/components/layout/site-header"

export function ArchivedTableNotice() {
  return (
    <>
      <SiteHeader active="/group" />
      <main className="reading-width">
        <h1 className="page-title">アーカイブ済みのテーブルです</h1>
        <p className="mt-3">
          現在は幹事だけが見られます。もう一度使うときは、幹事にアーカイブの解除をお願いしてください。
        </p>
        <Link className="outline-action mt-6" href="/group">
          テーブル一覧へ
        </Link>
      </main>
    </>
  )
}
