import Link from "next/link"

export function FeaturesSection() {
  return <section className="mx-auto w-full max-w-4xl px-5 py-12 sm:px-8" aria-labelledby="how-heading">
    <h2 id="how-heading" className="text-2xl font-bold">注文から、支払いの確認まで。</h2>
    <ol className="mt-7 grid gap-6 sm:grid-cols-3">
      {[["注文を記録", "商品名・金額・数量を入力。グループなら、それぞれの端末から同じ会計を確認できます。"], ["分け方を決める", "立て替える人と、均等割り・傾斜配分を選び、会計を更新します。"], ["内訳を共有", "一人ずつの負担額を確認して共有。支払いが終わったら、支払済みを記録します。"]].map(([title, text], index) => <li key={title}><p className="text-sm font-semibold text-primary">{index + 1}</p><h3 className="mt-2 text-lg font-bold">{title}</h3><p className="mt-3 text-sm leading-7 text-muted-foreground">{text}</p></li>)}
    </ol>
    <p className="mt-7 text-sm leading-7 text-muted-foreground">グループの注文・会計はサーバーに保存され、参加者間で共有されます。ソロの記録は、このブラウザーに保存されます。<Link href="/privacy" className="ml-1 underline underline-offset-4">保存とプライバシーについて</Link></p>
  </section>
}
