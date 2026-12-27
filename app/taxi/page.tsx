import { TaxiCalculator } from "@/components/taxi/taxi-calculator"
import { publicPage } from "@/lib/page-metadata"

export const metadata = publicPage(
  "/taxi",
  "タクシー割り勘計算｜途中下車・距離ごとの料金",
  "タクシーのメーター料金と、途中で降りる場所までの距離・人数を入力。各区間を乗り合わせた人で割り勘できます。運転代行の概算にも対応。",
)

export default function TaxiPage() {
  return <TaxiCalculator />
}
