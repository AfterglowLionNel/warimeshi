import Link from "next/link"
import { Calculator, Users, NotebookPen, Car, ChevronRight } from "lucide-react"

const modes = [
  { href: "/calc", icon: Calculator, title: "金額と人数で割る", description: "合計が分かっているとき。均等割り・傾斜配分に。" },
  { href: "/group", icon: Users, title: "みんなで注文を共有する", description: "招待リンクで参加。注文から支払い確認まで。" },
  { href: "/solo", icon: NotebookPen, title: "自分の注文を記録する", description: "ひとりで記録して、端末に保存。ログイン不要。" },
  { href: "/taxi", icon: Car, title: "タクシー代を分ける", description: "同じ場所まででも、途中で降りる人がいても。" },
]

export function HeroSection() {
  return (
    <section className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-10 sm:px-8 sm:py-16 lg:grid-cols-[1.3fr_1fr] lg:items-center lg:gap-16" aria-labelledby="home-title">
      <div>
        <p className="mb-4 text-sm text-muted-foreground">飲み会・旅行・帰りのタクシーに</p>
        <h1 id="home-title" className="text-[clamp(2rem,4.5vw,3.5rem)] font-bold leading-[1.35] tracking-tight">お会計のあとも、<br />気持ちよく。</h1>
        <p className="mt-5 max-w-lg text-base leading-8 text-muted-foreground">注文の記録も、ひとりずつの負担額も。<br className="hidden sm:block" />warimeshiで、みんなの割り勘を計算できます。</p>
        <nav aria-label="目的から始める" className="mt-7">
          {modes.map((mode, index) => (
            <Link key={mode.href} href={mode.href} className={`group flex min-h-20 items-center gap-4 py-4 transition-colors ${index === 0 ? "mb-2 rounded-2xl bg-[var(--wm-brand)] px-4 text-[var(--wm-brand-ink)] hover:bg-[var(--wm-brand-hover)]" : "border-b border-[var(--wm-line-strong)] px-2 text-foreground hover:bg-accent"}`}>
              <mode.icon aria-hidden="true" className="h-6 w-6 shrink-0" strokeWidth={1.8} />
              <span className="min-w-0 flex-1"><span className="block text-base font-bold">{mode.title}</span><span className={`mt-1 block text-sm leading-6 ${index === 0 ? "text-[var(--wm-brand-ink)]" : "text-muted-foreground"}`}>{mode.description}</span></span>
              <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0" />
            </Link>
          ))}
        </nav>
        <p className="mt-4 text-sm text-muted-foreground">無料・インストール不要。グループもゲストで参加できます。</p>
      </div>
      <figure className="wm-receipt mx-auto w-full max-w-sm bg-white px-6 py-8 sm:px-8" style={{ borderTop: "6px solid var(--wm-brand)" }}>
        <figcaption className="flex items-center justify-between gap-3 border-b border-dashed border-[var(--wm-line-strong)] pb-5"><span className="font-bold">金曜のごはん会</span><span className="text-sm text-muted-foreground">計算例</span></figcaption>
        <p className="mt-6 text-sm text-muted-foreground">3人で分ける合計</p>
        <p className="wm-num mt-2 text-5xl font-semibold tracking-tight text-primary">¥3,200</p>
        <dl className="my-7 space-y-4 text-base">
          {[["たろう", "1,067"], ["はなこ", "1,067"], ["みき", "1,066"]].map(([name, amount]) => <div key={name} className="flex justify-between gap-4"><dt>{name}</dt><dd className="wm-num font-semibold">¥{amount}</dd></div>)}
        </dl>
        <div className="border-t border-dashed border-[var(--wm-line-strong)] pt-5"><p className="font-bold text-[var(--wm-success)]">端数まで、合計ぴったり。</p><p className="mt-2 text-sm leading-6 text-muted-foreground">割り切れない2円は、2人が1円ずつ。<br />だれがいくら負担するかを確認できます。</p></div>
      </figure>
    </section>
  )
}
