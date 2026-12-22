"use client"

import Image from "next/image"
import Link from "next/link"
import { ArrowRight, Download } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import { CopyAction } from "@/components/layout/controls"

const prompts = [
  ["receipt", "レシートから注文を入れる", "warimeshiで選んだテーブルに、このレシートの注文を入れたい。品名・単価・数量・合計を見せて。誰の注文かは私に聞いて。まだ登録しないで。"],
  ["talk", "会話から追加する", "warimeshiで、今選んだテーブルに、みなとの焼きおにぎりを1個300円で2個、あおいのだし巻き卵を650円で1つ追加したい。登録前に合計と内訳を見せて。"],
  ["menu", "店のメニューを写真から作る", "warimeshiで、今選んだテーブルに、この写真のメニューを保存したい。まず品名と単価を一覧にして。私が確認したらメニューだけを保存して。注文はまだ入れないで。"],
  ["settle", "支払いを確認する", "warimeshiで、今選んだテーブルを均等に割ったら、誰が誰にいくら払う？ 立て替えた人と金額を私に確認してから計算して。まだ確定しないで。"],
  ["taxi", "途中で降りる人の分を計算する", "warimeshiでタクシー代3,200円を2人で分けて。1人は出発から2km、もう1人はそこから3km乗った。乗った距離の割合で計算して、結果だけ教えて。"],
] as const

const labels = ["レシート", "会話", "メニュー", "精算", "タクシー"]

export function Examples({ orders }: { orders: ReactNode }) {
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
  const [kind, title, message] = prompts[active]
  return <div className="guide-pair prompt-pair">
    <div className="prompt-list">
      <div className="prompt-tabs" role="group" aria-label="お願いしたいこと">
        {prompts.map(([id], i) => <button id={id} key={id} type="button" aria-pressed={active === i} onClick={() => {
          setActive(i)
          window.history.replaceState(null, "", "#" + id)
        }}>{labels[i]}</button>)}
      </div>
      <h3 className="mt-5" aria-live="polite">{title}</h3>
      <p className="guide-speech">{message}</p>
      <CopyAction text={message} label="この文をコピー" className="outline-action w-full mt-4" />
      <noscript>{prompts.slice(1).map(([id, heading, example]) => <div key={id}>
        <h3 className="mt-5">{heading}</h3>
        <p className="guide-speech">{example}</p>
      </div>)}</noscript>
      {kind === "receipt" && <div className="prompt-hints">
        <div className="receipt-practice">
          <a href="/guide/receipt-sample.png" target="_blank" rel="noreferrer">
            <Image src="/guide/receipt-sample.png" width={1056} height={1080} unoptimized
              alt="練習用レシートを拡大。焼きおにぎり300円が2点、だし巻き卵650円が1点。" />
          </a>
          <div>
            <h4>見本で試す</h4>
            <p>この画像をAIに添付し、上の文を送ります。2品で合計<strong>1,250円</strong>と読めたら、練習はここまでです。</p>
            <a className="action-link" href="/guide/receipt-sample.png" download="warimeshi-receipt.png">
              <Download size={16} aria-hidden />見本を保存
            </a>
          </div>
        </div>
        <h4>自分のレシートで登録するとき</h4>
        <p>カード番号や個人情報を隠し、品名から合計まで写します。誰が何を頼んだかを伝え、金額と重複がないかを確かめてから「登録して」と送ります。</p>
        <Link href="/guide#photo" className="action-link">LINEから写真を渡す方法<ArrowRight size={16} aria-hidden /></Link>
      </div>}
      {kind === "talk" && <div className="prompt-hints">
        <h4>AIからの返答例</h4>
        <p>みなとが600円、あおいが650円。合計 <strong>1,250円</strong> で「金曜のごはん」に登録しますか？</p>
        <p className="guide-speech">うん、その内容で登録して。</p>
        <Link href="/group" className="action-link">テーブル一覧で注文を確認する<ArrowRight size={16} aria-hidden /></Link>
      </div>}
      {kind === "menu" && <div className="prompt-hints">
        <h4>メニューの写真を送るとき</h4>
        <p>品名と値段が対応するように写します。税込か税抜かを確かめ、読めなかった値段は保存前に伝えます。</p>
      </div>}
      {kind === "settle" && <p className="mt-5">精算の確定は幹事が行います。支払い済みのチェックは記録用です。実際の送金は別途行ってください。</p>}
      {kind === "taxi" && <Link href="/taxi" className="action-link mt-4">タクシー割り勘で試す<ArrowRight size={16} aria-hidden /></Link>}
    </div>
    {(kind === "receipt" || kind === "talk") && orders}
    {kind === "menu" && <figure className="trial-example">
      <figcaption className="note">AIが読み取ったメニューの例</figcaption>
      <ul>
        <li>焼きおにぎり<strong>300円</strong></li>
        <li>だし巻き卵<strong>650円</strong></li>
        <li>枝豆<strong>金額を確認</strong></li>
      </ul>
      <p className="guide-speech">枝豆は380円。3品とも税込です。メニューに保存して。</p>
      <p>保存した品はテーブルの「メニュー」に並びます。注文の件数や合計は変わりません。</p>
    </figure>}
    {kind === "settle" && <figure className="trial-example">
      <figcaption className="note">2人で均等に割る場合の会話例</figcaption>
      <p className="guide-speech">みなとが1,250円をまとめて払ったよ。</p>
      <p>1人あたり625円です。<strong>あおいがみなとに625円</strong>を払います。精算はまだ確定していません。</p>
    </figure>}
    {kind === "taxi" && <figure className="trial-example">
      <figcaption className="note">乗った距離で分けた場合の返答例</figcaption>
      <p>2人目が乗った距離は、最初の2kmと次の3kmを合わせて5kmです。</p>
      <ul><li>1か所目で降りた人（2km）<strong>914円</strong></li>
        <li>2か所目で降りた人（5km）<strong>2,286円</strong></li>
        <li>合計<strong>3,200円</strong></li></ul>
    </figure>}
  </div>
}
