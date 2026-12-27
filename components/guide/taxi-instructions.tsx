import Image from "next/image"
import { Expand } from "lucide-react"
import { ImageViewer } from "@/app/guide/ai/image-viewer"
import "./instructions.css"

const sample = {
  src: "/guide/taxi-example.png",
  width: 788,
  height: 996,
  alt: "途中で降りる場合の入力例。メーター料金3,000円。駅前から2kmでたかしが1人、そこから3kmであかりが1人降ります。",
}

export function TaxiInstructions() {
  return (
    <div className="taxi-example">
      <p>たかしさんとあかりさんが駅前で乗り、たかしさんが先に降りる例です。</p>
      <div className="taxi-example-pair">
        <ImageViewer {...sample} title="タクシー割り勘の入力例" className="taxi-example-image">
          <Image {...sample} alt={sample.alt} unoptimized />
          <span>
            <Expand size={15} aria-hidden />
            入力例を拡大
          </span>
        </ImageViewer>
        <div>
          <ol className="how-steps">
            <li>
              <strong>「途中で降りる」を選ぶ</strong>
              <p>
                最後に降りるときのメーター料金 <b>3,000円</b> を入れます。
              </p>
            </li>
            <li>
              <strong>1か所目は、たかしさん</strong>
              <p>
                駅前から <b>2km</b> のところで降ります。「出発地から」に <b>2</b>、降りる人数を{" "}
                <b>1人</b> にします。
              </p>
            </li>
            <li>
              <strong>2か所目は、あかりさん</strong>
              <p>
                そこからさらに <b>3km</b> なので「前の場所から」に <b>3</b>、降りる人数を <b>1人</b>{" "}
                にします。出発地からの合計5kmは入れません。
              </p>
            </li>
            <li>
              <strong>1人ずつの金額を確認する</strong>
              <p>最初の2km分は2人で600円ずつ。残りの3km分はあかりさんが1,800円を負担します。</p>
            </li>
          </ol>
          <dl className="example-fares">
            <div>
              <dt>たかしさん</dt>
              <dd>600円</dd>
            </div>
            <div>
              <dt>あかりさん</dt>
              <dd>2,400円</dd>
            </div>
          </dl>
        </div>
      </div>
      <p className="example-note-text">
        名前や場所は空欄でも計算できます。全員が同じ場所で降りる場合は「同じ場所で降りる」を選び、メーター料金と乗車人数を入れます。
      </p>
    </div>
  )
}
