import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { SplitCalculator } from "@/components/calc/split-calculator"
import { FaqSection } from "@/components/landing/faq-section"
import { CalculatorArt } from "@/components/layout/illustrations"
import { SiteHeader } from "@/components/layout/site-header"
import { HelpDialog } from "@/components/guide/help-dialog"
import { CalcInstructions } from "@/components/guide/calc-instructions"
import { publicPage } from "@/lib/page-metadata"
import { readCalculatorInput } from "@/lib/utils/calc-input"

export const metadata = publicPage(
  "/calc",
  "割り勘計算機｜金額と人数で1人分を計算",
  "合計金額と人数を入れると、端数まで1円単位で分けられます。均等割り、少なめ・多めの調整、ルーレットに対応。ログインせずに使えて、結果をコピーできます。",
)

const questions = [
  {
    question: "割り切れない1円はどう分けますか？",
    answer:
      "3,200円を3人で均等に分けると、1,067円が2人、1,066円が1人です。名前を付けた場合は上から順に1円ずつ加えます。",
  },
  {
    question: "少なめ・普通・多めの差は？",
    answer:
      "普通を1とすると、少なめは0.5、多めは1.5です。3人がそれぞれ少なめ・普通・多めなら、6,000円を1,000円・2,000円・3,000円に分けます。",
  },
  {
    question: "ルーレットで決められるのは？",
    answer:
      "100円未満の端数を引き受ける人、最大500円引きになる人、全額を払う人を抽選できます。誰かを割引した分は、ほかの人で均等に負担します。",
  },
  {
    question: "名前や計算結果は残りますか？",
    answer:
      "名前は任意です。この画面の入力は保存されません。結果を残すには「結果をコピー」を使ってください。",
  },
  {
    question: "注文や立て替えも記録できますか？",
    answer:
      "グループ割り勘では、各自の注文、シェアした料理、立て替えた金額を記録して、誰にいくら払うか確認できます。自分だけの記録にはソロ注文メモを使えます。",
  },
]

export default async function CalcPage({
  searchParams,
}: {
  searchParams: Promise<Parameters<typeof readCalculatorInput>[0]>
}) {
  const initial = readCalculatorInput(await searchParams)
  const help = { title: "割り勘計算機の使い方", children: <CalcInstructions /> }
  return (
    <>
      <SiteHeader active="/calc" help={help} />
      <main className="work-width">
        <div className="page-heading">
          <div className="tool-heading">
            <h1>割り勘計算機</h1>
            <HelpDialog {...help} label="使い方" />
          </div>
          <CalculatorArt />
        </div>
        <SplitCalculator key={JSON.stringify(initial)} initial={initial} />
        <div className="calc-help">
          <FaqSection
            heading="割り勘計算機の使い方"
            items={questions}
            jsonLdId="calc-faq-heading"
          />
          <Link className="action-link" href="/group">
            みんなで注文を記録する
            <ArrowRight size={15} aria-hidden />
          </Link>
        </div>
      </main>
    </>
  )
}
