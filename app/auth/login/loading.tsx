import { SiteHeader } from "@/components/layout/site-header"

export default function Loading() {
  return (
    <>
      <SiteHeader minimal />
      <main className="reading-width">
        <h1 className="page-title">ログイン</h1>
        <p className="mt-4" role="status">
          ログインを準備しています…
        </p>
      </main>
    </>
  )
}
