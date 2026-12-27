import Link from "next/link"
import { SiteHeader } from "@/components/layout/site-header"
import { privatePage } from "@/lib/page-metadata"
import { signInMessage } from "../sign-in-message"

export const metadata = privatePage("ログインできませんでした")

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const { error } = await searchParams
  return (
    <>
      <SiteHeader minimal />
      <main className="reading-width">
        <h1 className="page-title">ログインできませんでした</h1>
        <p className="mt-3" role="alert">
          {signInMessage(error)}
        </p>
        <div className="grid gap-3 my-6">
          <Link href="/auth/login" className="main-action">
            ログインに戻る
          </Link>
          <Link href="/group" className="outline-action">
            グループ割り勘を開く
          </Link>
        </div>
        <Link className="action-link" href="/contact">
          解決しないときはお問い合わせへ
        </Link>
      </main>
    </>
  )
}
