"use client"

import { useEffect, useState } from "react"
import { CopyAction } from "@/components/layout/controls"

const prompts = [
  ["receipt", "レシートから注文を入れる", "warimeshiで、今日のテーブルの候補を見せて。選んだテーブルにレシートの内容を入れたい。登録前に、品名・単価・数量・合計を見せて。誰の注文か分からないものは聞いて。"],
  ["talk", "会話から追加する", "warimeshiで、今選んだテーブルに、みなとの焼きおにぎりを1個300円で2個、あおいのだし巻き卵を650円で1つ追加したい。登録前に合計と内訳を見せて。"],
  ["menu", "店のメニューを写真から作る", "warimeshiで、今選んだテーブルに、この写真のメニューを保存したい。まず品名と単価を一覧にして。私が確認したらメニューだけを保存して。注文はまだ入れないで。"],
  ["settle", "支払いを確認する", "warimeshiで、今選んだテーブルを均等に割ったら、誰が誰にいくら払う？ 立て替えた人と金額を私に確認してから計算して。まだ確定しないで。"],
  ["taxi", "途中で降りる人の分を計算する", "warimeshiでタクシー代3,200円を2人で分けて。1人は出発から2km、もう1人はそこから3km乗った。乗った距離の割合で計算して、結果だけ教えて。"],
] as const

const labels = ["レシート", "会話", "メニュー", "精算", "タクシー"]

export function Examples() {
  const [active, setActive] = useState(0)
  useEffect(() => {
    function sync() {
      const index = prompts.findIndex(([id]) => location.hash === "#" + id)
      if (index >= 0) setActive(index)
    }
    sync()
    window.addEventListener("hashchange", sync)
    return () => window.removeEventListener("hashchange", sync)
  }, [])
  const [, title, message] = prompts[active]
  return <div className="prompt-list">
    <div className="prompt-tabs" role="group" aria-label="お願いしたいこと">
      {prompts.map(([id], i) => <button id={id} key={id} type="button" aria-pressed={active === i} onClick={() => {
        setActive(i)
        window.history.replaceState(null, "", "#" + id)
      }}>{labels[i]}</button>)}
    </div>
    <h3 className="mt-5">{title}</h3>
    <p className="guide-speech">{message}</p>
    <CopyAction text={message} label="この文をコピー" className="outline-action w-full mt-4" />
    <noscript>{prompts.slice(1).map(([id, heading, example]) => <div key={id}>
      <h3 className="mt-5">{heading}</h3>
      <p className="guide-speech">{example}</p>
    </div>)}</noscript>
    <p className="note mt-4">精算の確定は原則として幹事が行います。支払い済みのチェックは記録用です。実際の送金は別途行ってください。</p>
  </div>
}
