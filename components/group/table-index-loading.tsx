import { SiteHeader } from "@/components/layout/site-header"

export default function TableIndexLoading() {
  return (
    <>
      <SiteHeader active="/group" />
      <main className="work-width">
        <p className="note" role="status">
          テーブルを読み込んでいます…
        </p>
      </main>
    </>
  )
}
