import { publicMetadata } from "@/lib/site"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { SplitCalculator } from "@/components/calc/split-calculator"
import { FaqSection } from "@/components/landing/faq-section"
import { readCalculatorInput } from "@/lib/utils/calc-input"

export const metadata = publicMetadata("/calc", "金額と人数で割り勘計算", "合計金額と人数から1人あたりの支払いを計算。1円単位の端数配分、多め・少なめの調整、結果のコピーに対応します。ログイン不要。")

const CALC_FAQ_ITEMS = [
  { question: "何を入力すれば計算できますか？", answer: "合計金額と人数を入力します。均等割りのほか、多め・普通・少なめで差をつけることもできます。" },
  { question: "端数はどう分けますか？", answer: "均等割りでは、割り切れない端数を1円ずつ配分します。3,200円を3人で分ける場合は、1,067円が2人、1,066円が1人です。" },
  { question: "お楽しみ調整は何ができますか？", answer: "端数を1人にまとめる、1人だけ割り引く、1人が全額を負担する調整を選べます。任意の機能なので、参加者と相談して使ってください。" },
  { question: "名前は必須ですか？", answer: "任意です。空欄なら番号で区別します。名前を入れると、コピーした計算結果でも誰の支払いかを確認できます。" },
  { question: "結果は保存されますか？", answer: "この画面で変更した入力は保存されません。再読み込みすると、最初に開いたときの入力へ戻ります。結果を残すにはコピーしてください。注文を記録してあとから再開したい場合は、ソロまたはグループを使います。" },
]

export default async function CalcPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const initial = readCalculatorInput(await searchParams)
  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-md px-4 pt-5">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            aria-label="戻る"
            className="-ml-1 inline-flex h-9 w-9 items-center justify-center rounded-lg text-foreground hover:bg-[var(--wm-surface)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="flex-1">
            <div className="text-[12px] text-[var(--wm-ink-3)]">かんたん計算 · ログイン不要</div>
            <h1 className="mt-0.5 text-[18px] font-semibold leading-tight">割り勘計算機</h1>
          </div>
        </div>

        <p className="mt-4 rounded-[12px] bg-[var(--wm-surface)] p-3 text-[12px] leading-relaxed text-[var(--wm-ink-2)]">
          合計金額と人数を入力して、誰がいくら払うかを確認できます。
        </p>

        <div className="mt-4">
          {initial.error && <p role="alert" className="mb-4 text-sm leading-relaxed text-destructive">{initial.error}</p>}
          <SplitCalculator key={`${initial.amount}:${initial.personCount}`} initialAmount={initial.amount} initialPersonCount={initial.personCount} />
        </div>
      </div>

      <div className="mt-10">
        <FaqSection
          heading="割り勘計算機 よくある質問"
          items={[...CALC_FAQ_ITEMS]}
          jsonLdId="calc-faq-heading"
        />
      </div>
    </main>
  )
}
