import { publicMetadata } from "@/lib/site"
import Link from "next/link"
import { TaxiCalculator } from "@/components/taxi/taxi-calculator"
import { FaqSection } from "@/components/landing/faq-section"
import { ArrowLeft } from "lucide-react"

const TAXI_FAQ_ITEMS = [
  { question: "メーター金額はどう分けますか？", answer: "「金額」で総額と人数を入力すると均等割りします。端数は1円ずつ配分し、支払いの合計を元の金額に合わせます。" },
  { question: "途中で降りる人がいる場合は？", answer: "全員が同じ場所から乗った場合に使えます。「区間別」で、前の地点からの距離と、そこで降りる人数を順番に入力してください。各区間の距離料金を、その区間に乗っている人で分けます。途中からの乗車には対応していません。" },
  { question: "高速料金などを全員で均等に分けられますか？", answer: "区間別のメーター金額入力で「均等加算分」に入力します。この金額は距離によらず全員で分けます。メーター金額に含めた料金を、もう一度加えないようにしてください。" },
  { question: "距離だけでも料金を計算できますか？", answer: "「距離」または区間別の料金設定計算で概算できます。設定例は現行の運賃を示すものではありません。利用する事業者の料金へ変更してください。時間加算などは含まれないため、実際の精算にはメーター金額を使います。" },
  { question: "計算を保存・共有できますか？", answer: "グループのテーブルからタクシー計算を開き、「この計算を共有」で保存します。他の参加者は「保存済みを読み込む」で確認できます。このページ単体の入力は保存されず、再読み込みや画面の移動で失われます。" },
]

export const metadata = publicMetadata("/taxi", "タクシー代の割り勘・途中下車の計算", "メーター金額を人数で分け、途中下車がある場合は区間ごとの距離と降車人数で配分します。入力した料金設定による概算にも対応。")

export default function TaxiPage() {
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
            <div className="text-[12px] text-[var(--wm-ink-3)]">区間別計算 · 途中下車 OK</div>
            <h1 className="mt-0.5 text-[18px] font-semibold leading-tight">タクシー割り勘</h1>
          </div>
        </div>

        <p className="mt-4 rounded-[12px] bg-[var(--wm-surface)] p-3 text-[12px] leading-relaxed text-[var(--wm-ink-2)]">
          タクシーや運転代行の料金を分けられます。途中で降りる人がいる場合は、乗った区間に合わせて計算できます。
        </p>

        <div className="mt-4">
          <TaxiCalculator />
        </div>

        <section aria-labelledby="taxi-example-heading" className="mt-10 text-base leading-relaxed text-muted-foreground">
          <h2 id="taxi-example-heading" className="text-lg font-semibold text-foreground">
            2人が別々の場所で降りる場合を計算します
          </h2>
          <p className="mt-3">
            同じ場所から2人で乗り、2km先で1人が降り、残った1人がさらに3km乗ったとします。
            最後のメーター金額が3,200円なら、この計算方法では次の負担になります。
          </p>
          <dl className="mt-4 divide-y divide-border border-y border-border text-foreground">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
              <dt>先に降りる人</dt>
              <dd className="wm-num font-semibold">640円</dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
              <dt>最後まで乗る人</dt>
              <dd className="wm-num font-semibold">2,560円</dd>
            </div>
          </dl>
          <ol className="mt-4 list-decimal space-y-2 pl-5">
            <li>最初の2km分は1,280円です。2人で分けると、1人640円になります。</li>
            <li>残りの3km分は1,920円です。最後まで乗る人は640円を足して、2,560円を払います。</li>
          </ol>
          <p className="mt-4">
            試すときは「区間別」→「メーター金額から」を選び、メーター総額に3,200円を入力します。
            全員で均等に頭割りする固定額は0円にしてください。
          </p>
          <p className="mt-3">
            1区間目は2km・降りる人1人を入力し、「次の降車地を追加」で2区間目を3km・降りる人1人にします。
          </p>
          <p className="mt-3 text-sm">
            最後のメーター金額が分かってから、総額を区間の距離に比例させて分ける例です。
            各区間の実際のメーター増分とは異なる場合があります。
          </p>
        </section>
      </div>

      <div className="mt-10">
        <FaqSection
          heading="タクシー割り勘 詳しい使い方・よくある質問"
          items={[...TAXI_FAQ_ITEMS]}
          jsonLdId="taxi-faq-heading"
        />
      </div>
    </main>
  )
}
