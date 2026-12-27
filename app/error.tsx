"use client"

import Link from "next/link"
import { SiteHeader } from "@/components/layout/site-header"

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <>
      <SiteHeader minimal />
      <main className="reading-width">
        <h1 className="page-title">画面を開けませんでした</h1>
        <p className="my-4">
          通信を確認してから、もう一度お試しください。保存中だった場合は、先に記録を確認してください。
        </p>
        <div className="grid gap-3">
          <button className="main-action" onClick={retry} type="button">
            もう一度試す
          </button>
          <Link href="/group" className="outline-action">
            テーブル一覧を開く
          </Link>
          <Link href="/contact" className="action-link">
            お問い合わせ
          </Link>
        </div>
      </main>
    </>
  )
}
