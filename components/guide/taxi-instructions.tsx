"use client"

import { useState } from "react"
import Image from "next/image"
import { Expand } from "lucide-react"
import { ImageViewer } from "@/app/guide/ai/image-viewer"
import { formatYen } from "@/lib/utils/format"
import { taxiExamples, type DropOff, type FareEntry } from "./taxi-examples"
import "./instructions.css"

// 選ぶ言葉は、計算の画面のボタンと同じにする。
const dropOffs: [DropOff, string][] = [
  ["stops", "途中で降りる"],
  ["same", "同じ場所で降りる"],
]
const fareEntries: [FareEntry, string][] = [
  ["meter", "メーター料金を入力"],
  ["estimate", "距離から概算"],
]

/** 計算の画面から開くときは、そのとき選んでいる入れ方の例を先に出す。 */
export function TaxiInstructions({
  dropOff: shownDropOff = "stops",
  fare: shownFare = "meter",
}: {
  dropOff?: DropOff
  fare?: FareEntry
}) {
  const [dropOff, setDropOff] = useState(shownDropOff)
  const [fare, setFare] = useState(shownFare)
  const { scene, image, steps, shares } = taxiExamples[dropOff][fare]
  return (
    <div className="taxi-example">
      <div className="text-tabs" role="group" aria-label="降りる場所">
        {dropOffs.map(([value, label]) => (
          <button
            type="button"
            key={value}
            aria-pressed={dropOff === value}
            onClick={() => setDropOff(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="example-fare-entry" role="group" aria-label="料金の入れ方">
        {fareEntries.map(([value, label]) => (
          <button
            type="button"
            key={value}
            aria-pressed={fare === value}
            onClick={() => setFare(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <p>{scene}</p>
      <div className="taxi-example-pair">
        <ImageViewer {...image} title="タクシー割り勘の入力例" className="taxi-example-image">
          <Image {...image} alt={image.alt} unoptimized />
          <span>
            <Expand size={15} aria-hidden />
            入力例を拡大
          </span>
        </ImageViewer>
        <div>
          <ol className="how-steps">
            {steps.map(({ title, detail }) => (
              <li key={title}>
                <strong>{title}</strong>
                <p>{detail}</p>
              </li>
            ))}
          </ol>
          <dl className="example-fares">
            {shares.map(({ who, amount }) => (
              <div key={who}>
                <dt>{who}</dt>
                <dd>{formatYen(amount)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {dropOff === "stops" && (
        <p className="example-note-text">名前や場所は空欄でも計算できます。</p>
      )}
    </div>
  )
}
