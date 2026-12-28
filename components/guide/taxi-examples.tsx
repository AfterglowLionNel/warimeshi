import type { ReactNode } from "react"

export type DropOff = "stops" | "same"
export type FareEntry = "meter" | "estimate"

interface TaxiExample {
  scene: string
  image: { src: string; width: number; height: number; alt: string }
  steps: { title: string; detail: ReactNode }[]
  /** 計算の画面に、画像と同じ内容を入れたときの負担額。 */
  shares: { who: string; amount: number }[]
}

const twoStops = "たかしさんとあかりさんが駅前で乗り、たかしさんが先に降りる例です。"
const sameStop = "3人で乗り、全員が同じ場所で降りる例です。"
const withoutMeter = "メーター料金が分からないときは、距離から計算できます。"
const fareRates = {
  title: "車種と料金を合わせる",
  detail:
    "夜に割増があるときは「深夜割増 20%」にチェックを入れます。初乗りや迎車の料金は「料金設定・割増・割引」で変えられます。",
}

export const taxiExamples: Record<DropOff, Record<FareEntry, TaxiExample>> = {
  stops: {
    meter: {
      scene: twoStops,
      image: {
        src: "/guide/taxi-example.png",
        width: 788,
        height: 996,
        alt: "途中で降りる場合の入力例。メーター料金3,000円。駅前から2kmでたかしが1人、そこから3kmであかりが1人降ります。",
      },
      steps: [
        {
          title: "「途中で降りる」を選ぶ",
          detail: (
            <>
              最後に降りるときのメーター料金 <b>3,000円</b> を入れます。
            </>
          ),
        },
        {
          title: "1か所目は、たかしさん",
          detail: (
            <>
              駅前から <b>2km</b> のところで降ります。「出発地から」に <b>2</b>、降りる人数を{" "}
              <b>1人</b> にします。
            </>
          ),
        },
        {
          title: "2か所目は、あかりさん",
          detail: (
            <>
              そこからさらに <b>3km</b> なので「前の場所から」に <b>3</b>、降りる人数を <b>1人</b>{" "}
              にします。出発地からの合計5kmは入れません。
            </>
          ),
        },
        {
          title: "1人ずつの金額を確認する",
          detail: "最初の2km分は2人で600円ずつ。残りの3km分はあかりさんが1,800円を負担します。",
        },
      ],
      shares: [
        { who: "たかしさん", amount: 600 },
        { who: "あかりさん", amount: 2400 },
      ],
    },
    estimate: {
      scene: twoStops + withoutMeter,
      image: {
        src: "/guide/taxi-estimate.png",
        width: 788,
        height: 1294,
        alt: "途中で降りる場合に、距離から概算する入力例。駅前から2kmでたかしが1人、そこから3kmであかりが1人降ります。車種はタクシー、初乗り500円、加算392円/km、迎車420円です。",
      },
      steps: [
        {
          title: "「距離から概算」を選ぶ",
          detail:
            "「途中で降りる」を選んでから、メーター料金の右にある「距離から概算」を押します。",
        },
        {
          title: "降りる場所ごとに距離と人数を入れる",
          detail: (
            <>
              1か所目のたかしさんは駅前から <b>2km</b>、2か所目のあかりさんはそこからさらに{" "}
              <b>3km</b> です。降りる人数はどちらも <b>1人</b> にします。
            </>
          ),
        },
        fareRates,
        {
          title: "1人ずつの概算を確認する",
          detail: (
            <>
              合計の概算は <b>2,450円</b>{" "}
              です。実際の料金が分かったら「メーター料金を入力」を押すと、距離と人数を残したまま計算し直せます。
            </>
          ),
        },
      ],
      shares: [
        { who: "たかしさん", amount: 616 },
        { who: "あかりさん", amount: 1834 },
      ],
    },
  },
  same: {
    meter: {
      scene: sameStop,
      image: {
        src: "/guide/taxi-same.png",
        width: 788,
        height: 528,
        alt: "同じ場所で降りる場合の入力例。メーター料金3,000円、乗車人数は3人です。",
      },
      steps: [
        {
          title: "「同じ場所で降りる」を選ぶ",
          detail: (
            <>
              メーター料金 <b>3,000円</b>{" "}
              を入れます。高速料金も一緒に割るときは、足した金額を入れます。
            </>
          ),
        },
        {
          title: "乗車人数を入れる",
          detail: (
            <>
              自分も数えて <b>3人</b> にします。
            </>
          ),
        },
        {
          title: "1人あたりの金額を確認する",
          detail: "3,000円を3人で均等に分けます。",
        },
      ],
      shares: [{ who: "1人あたり", amount: 1000 }],
    },
    estimate: {
      scene: sameStop + withoutMeter,
      image: {
        src: "/guide/taxi-same-estimate.png",
        width: 788,
        height: 816,
        alt: "同じ場所で降りる場合に、距離から概算する入力例。走行距離は5km、乗車人数は3人です。車種はタクシー、初乗り500円、加算392円/km、迎車420円です。",
      },
      steps: [
        {
          title: "「距離から概算」を選ぶ",
          detail:
            "「同じ場所で降りる」を選んでから、メーター料金の右にある「距離から概算」を押します。",
        },
        {
          title: "走行距離と乗車人数を入れる",
          detail: (
            <>
              乗ってから降りるまでの <b>5km</b> を入れ、自分も数えて <b>3人</b> にします。
            </>
          ),
        },
        fareRates,
        {
          title: "1人あたりの概算を確認する",
          detail: (
            <>
              合計の概算は <b>2,450円</b> です。1円単位で割り切れないので、2人が1円多く払います。
            </>
          ),
        },
      ],
      shares: [
        { who: "2人は", amount: 817 },
        { who: "1人は", amount: 816 },
      ],
    },
  },
}
