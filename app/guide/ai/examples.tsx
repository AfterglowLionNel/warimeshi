"use client"

import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Car,
  ChevronRight,
  CirclePlus,
  Expand,
  MessagesSquare,
  Mic,
  Plus,
  ReceiptText,
  Search,
  Users,
} from "lucide-react"
import { ImageViewer } from "./image-viewer"
import { PracticePad, sampleMenu } from "./practice-pad"
import { OrderDemo } from "./walkthrough"

const examples = [
  ["receipt", "レシートを読む", ReceiptText],
  ["talk", "会話で記録する", MessagesSquare],
  ["menu", "メニューを調べる", Search],
  ["pad", "ボタンで追加する", CirclePlus],
  ["settle", "精算額を出す", Users],
  ["taxi", "タクシー代を割る", Car],
] as const

export type ExampleId = (typeof examples)[number][0]
export function findExample(anchor: string) {
  return examples.find(([id]) => id === anchor)?.[0]
}

function Receipt() {
  return (
    <ImageViewer
      title="練習用レシート"
      src="/guide/receipt-sample.png"
      width={1056}
      height={1080}
      className="chat-attachment"
      alt="焼きおにぎり300円が2点、だし巻き卵650円が1点。合計1,250円。"
    >
      <Image src="/guide/receipt-sample.png" width={1056} height={1080} alt="" unoptimized />
      <Expand size={14} aria-hidden />
    </ImageViewer>
  )
}

type Turn = [speaker: "あなた" | "AI", message: ReactNode]
const conversations: Record<ExampleId, { title: string; turns: Turn[] }> = {
  receipt: {
    title: "写真から品名・単価・個数を読み取る",
    turns: [
      [
        "あなた",
        <>
          <Receipt />
          このレシートを読んで。誰の分かはあとで伝えるね。
        </>,
      ],
      [
        "AI",
        <>
          焼きおにぎりが<span>300円</span>で<span>2個</span>、だし巻き卵が<span>650円</span>で
          <span>1つ</span>。合計は<strong>1,250円</strong>です。誰の分ですか？
        </>,
      ],
      ["あなた", "おにぎりはみなと、だし巻きはあおい。登録前に内訳を見せて。"],
      [
        "AI",
        <>
          みなとさんが<span>600円</span>、あおいさんが<span>650円</span>
          です。「金曜のごはん」に登録しますか？
        </>,
      ],
    ],
  },
  talk: {
    title: "何人分かの注文をまとめて伝える",
    turns: [
      [
        "あなた",
        <>
          みなとに<span>300円</span>の焼きおにぎりを<span>2個</span>。あおいに<span>650円</span>
          のだし巻き卵を<span>1つ</span>。
        </>,
      ],
      [
        "AI",
        <>
          みなとさんが<span>600円</span>、あおいさんが<span>650円</span>。合計
          <strong>1,250円</strong>です。「金曜のごはん」に追加しますか？
        </>,
      ],
      ["あなた", "うん、お願い。"],
      [
        "AI",
        <>
          注文を<span>2件</span>、登録しました。
        </>,
      ],
    ],
  },
  menu: {
    title: "お店のメニューを調べてテーブルに保存する",
    turns: [
      ["あなた", "「食堂わりめし 駅前店」の公式サイトで、一品料理の税込価格を調べて。"],
      [
        "AI",
        <>
          焼きおにぎりが<span>300円</span>、だし巻き卵が<span>650円</span>、枝豆が<span>380円</span>
          です。手元のメニューと合っていますか？
        </>,
      ],
      [
        "あなた",
        <>
          合ってるよ。その<span>3品</span>をメニューに保存して。
        </>,
      ],
      [
        "AI",
        <>
          <span>3品</span>を保存しました。参加者もこのメニューから選べます。注文はまだ
          <span>0件</span>です。
        </>,
      ],
    ],
  },
  pad: {
    title: "チャットで商品と数量を選んで記録する",
    turns: [
      ["あなた", "今保存したメニューから、ボタンで選べる注文画面を開いて。"],
      [
        "AI",
        "「金曜のごはん」の注文画面を開きました。名前を選び、商品ごとに「＋」で数量を増やせます。",
      ],
    ],
  },
  settle: {
    title: "立て替えた人にいくら返すか確認する",
    turns: [
      [
        "あなた",
        <>
          「金曜のごはん」を<span>2人</span>で均等に割ったらいくら？ まだ確定しないで。
        </>,
      ],
      [
        "AI",
        <>
          合計<span>1,250円</span>なので<span>1人</span>
          <span>625円</span>です。お店では誰がいくら払いましたか？
        </>,
      ],
      ["あなた", "みなとが全額まとめて払ったよ。"],
      [
        "AI",
        <>
          あおいさんがみなとさんに<strong>625円</strong>払います。精算はまだ確定していません。
        </>,
      ],
    ],
  },
  taxi: {
    title: "降りる場所が違う人のタクシー代を計算する",
    turns: [
      [
        "あなた",
        <>
          タクシー代は<span>3,200円</span>。<span>2人</span>で乗って、みなとは<span>2km</span>
          で降りたよ。あおいはそこからあと<span>3km</span>。
        </>,
      ],
      [
        "AI",
        <>
          最初の<span>2km</span>は<span>1,280円</span>を<span>2人</span>で分けて、<span>1人</span>
          <span>640円</span>。残りの<span>3km</span>はあおいさんが<span>1,920円</span>を負担します。
        </>,
      ],
      ["あなた", "それぞれの合計は？"],
      [
        "AI",
        <>
          みなとさんは<strong>640円</strong>、あおいさんは<strong>2,560円</strong>です。
        </>,
      ],
    ],
  },
}

function Conversation({ kind }: { kind: ExampleId }) {
  return (
    <div className="example-window">
      <div className="example-window-head">
        <strong>ChatGPTでの会話例</strong>
        <span>見本</span>
      </div>
      <ol className="example-chat" role="list" aria-label="会話例">
        {conversations[kind].turns.map(([speaker, message], i) => (
          <li key={i} data-speaker={speaker}>
            <span>{speaker}</span>
            <div>{message}</div>
          </li>
        ))}
      </ol>
      <div className="example-compose" aria-hidden="true">
        <Plus size={20} />
        <span>入力欄の見本</span>
        <Mic size={18} />
        <span className="example-send">
          <ArrowUp size={18} strokeWidth={2.5} />
        </span>
      </div>
    </div>
  )
}

function Result({
  title,
  rows,
  children,
}: {
  title: string
  rows: [string, string][]
  children: ReactNode
}) {
  return (
    <div className="example-result">
      <h4>{title}</h4>
      <dl>
        {rows.map(([label, amount]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{amount}</dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  )
}

function Outcome({ kind }: { kind: ExampleId }) {
  if (kind === "pad") return <PracticePad />
  if (kind === "menu")
    return (
      <Result
        title="保存したメニュー（税込）"
        rows={sampleMenu.map(({ name, price }) => [name, price + "円"])}
      >
        <p>
          Web検索が使えるAIに、店名と支店名を伝えます。検索できないときや価格が違うときは、お店のメニューの写真を送ります。
        </p>
        <p>注文を記録するには、続けて「ボタンで選べる注文画面を開いて」と頼みます。</p>
        <a href="#pad" className="action-link">
          ボタンで追加を試す
          <ArrowRight size={16} aria-hidden />
        </a>
      </Result>
    )
  if (kind === "settle")
    return (
      <Result
        title="精算の試算"
        rows={[
          ["お店への支払い", "1,250円"],
          ["1人あたり", "625円"],
          ["あおい → みなと", "625円"],
        ]}
      >
        <p>
          幹事が精算を確定すると、テーブルで支払い済みのチェックができます。送金は各自で行います。
        </p>
        <Link href="/group" className="action-link">
          テーブルを確認する
          <ArrowRight size={16} aria-hidden />
        </Link>
      </Result>
    )
  if (kind === "taxi")
    return (
      <Result
        title="降りる場所ごとの支払額"
        rows={[
          ["みなと（2km）", "640円"],
          ["あおい（5km）", "2,560円"],
          ["合計", "3,200円"],
        ]}
      >
        <p>
          合計金額と、どこで何人降りたかを伝えます。各区間の料金を、そのときに乗っていた人だけで分けます。
        </p>
        <Link href="/taxi" className="action-link">
          タクシー割り勘で試す
          <ArrowRight size={16} aria-hidden />
        </Link>
      </Result>
    )
  const receipt = kind === "receipt"
  return (
    <div className="example-order">
      <Result
        title="登録後の注文"
        rows={[
          ["みなと ・ 焼きおにぎり × 2", "600円"],
          ["あおい ・ だし巻き卵", "650円"],
          ["合計", "1,250円"],
        ]}
      >
        <ImageViewer
          title="登録後の注文画面"
          src="/guide/orders.png"
          width={700}
          height={1500}
          className="action-link"
          alt="みなとの焼きおにぎりが600円、あおいのだし巻き卵が650円。注文2件で合計1,250円。"
        >
          <Expand size={15} aria-hidden />
          登録後の注文画面を拡大
        </ImageViewer>
      </Result>
      <OrderDemo receipt={receipt} />
      {receipt ? (
        <div className="example-note">
          <p>
            写真を送る前にカード番号などを隠します。金額と重複を確かめてから「登録して」と伝えます。
          </p>
          <Link href="/guide#photo" className="action-link">
            LINEから写真を渡す方法
            <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      ) : (
        <div className="example-note">
          <p>
            名前・品名・単価・個数を伝えます。間違えたら、テーブルの注文一覧で明細を押すと修正できます。
          </p>
          <Link href="/group" className="action-link">
            テーブルで注文を確認する
            <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}
    </div>
  )
}

export function Examples({ kind }: { kind?: ExampleId }) {
  if (!kind)
    return (
      <>
        <h2>会話例を見る</h2>
        <nav className="example-picker" aria-label="目的別の会話例">
          {examples.map(([id, label, Icon]) => (
            <a href={"#" + id} key={id} data-example={id}>
              <Icon size={20} aria-hidden />
              <span>
                {label}
                <small>{conversations[id].title}</small>
              </span>
              <ChevronRight size={16} aria-hidden />
            </a>
          ))}
        </nav>
        <noscript>
          {examples.map(([id]) => (
            <div key={id} id={id}>
              <h3>{conversations[id].title}</h3>
              <Conversation kind={id} />
            </div>
          ))}
        </noscript>
      </>
    )
  return (
    <>
      <a href="#order" className="plain-action examples-back">
        <ArrowLeft size={16} aria-hidden />
        会話例の一覧に戻る
      </a>
      <div id="example-content">
        <h2>{conversations[kind].title}</h2>
        <div className="chapter-pair example-pair">
          <div>
            <Conversation kind={kind} />
            {kind === "pad" && (
              <div className="example-note">
                <p>
                  「確認して登録」で内訳を見て、「注文を登録」で割り勘に反映します。お店への注文は別途行います。
                </p>
                <p>AIにボタンが出ないときは、テーブルの「メニュー」から選べます。</p>
                <a href="#menu" className="action-link">
                  メニューの作り方を見る
                  <ArrowRight size={16} aria-hidden />
                </a>
              </div>
            )}
          </div>
          <Outcome kind={kind} />
        </div>
      </div>
    </>
  )
}
