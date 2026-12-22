import Image from "next/image"
import Link from "next/link"
import { ArrowDown, ArrowLeft, ArrowRight, Expand } from "lucide-react"
import { PhotoArt } from "@/components/layout/illustrations"
import { SiteHeader } from "@/components/layout/site-header"
import { Examples } from "./examples"
import { publicPage } from "@/lib/page-metadata"
import { AiSetup, FirstCheck } from "./setup"
import "../guide.css"

export const metadata = publicPage("/guide/ai", "ChatGPT・Claudeで注文を記録する方法とMCPの接続手順",
  "レシートの写真や会話を注文にして、飲み会の割り勘に使う方法。ChatGPT・Claudeとwarimeshiをつなぐ手順、確認画面、依頼文の例、連携の解除を画像付きで紹介します。")

const screens = {
  orders: { height: 1182, alt: "金曜のごはんの注文タブ。みなとの焼きおにぎり2個が600円、あおいのだし巻き卵が650円、合計1,250円。" },
  consent: { height: 2016, alt: "サンプルAIの接続確認画面。戻り先、ログイン中のアカウント、許可する操作が並び、最後に許可する・許可しないのボタンがある。" },
  settings: { height: 710, alt: "設定の連携中のAIアプリ。アプリ名の右に連携を解除ボタンがあり、許可した日と操作が下に表示されている。" },
}

function Screen({ name, caption }: { name: keyof typeof screens; caption: string }) {
  const screen = screens[name]
  const path = "/guide/" + name + ".png"
  return <figure className={"guide-screen shot-" + name}>
    <a href={path} target="_blank" rel="noreferrer">
      <Image src={path} width={700} height={screen.height} alt={screen.alt} unoptimized />
      <span><Expand size={15} aria-hidden />拡大する</span>
    </a>
    <figcaption>{caption}</figcaption>
  </figure>
}

export default function AiGuide() {
  return <>
    <SiteHeader active="/guide/ai"><Link href="/guide"><ArrowLeft size={16} aria-hidden />使い方</Link></SiteHeader>
    <main className="work-width wm-guide ai-guide">
      <div className="guide-pair guide-intro">
        <div>
          <div className="page-heading"><h1>AIで注文を記録</h1><PhotoArt /></div>
          <p>レシートの写真や注文のメモを、ChatGPTかClaudeに送ります。内容を確認して登録すると、みんなのテーブルに注文が並びます。</p>
          <nav className="guide-index" aria-label="AI連携の使い方">
            <a href="#connect" className="main-action">AIアプリとつなぐ<ArrowDown size={17} aria-hidden /></a>
            <a href="#order" className="action-link">依頼文の例<ArrowDown size={16} aria-hidden /></a>
          </nav>
          <p className="note">AIとwarimeshiの接続にはMCPを使います。</p>
          <div className="guide-chat">
            <p className="guide-voice">AIに送るメッセージの例</p>
            <p className="guide-speech">「金曜のごはん」に、みなとの焼きおにぎりを300円で2個、あおいのだし巻き卵を650円で1つ。合計を先に見せて。</p>
            <p className="guide-reply">2件で <strong>1,250円</strong> です。登録しますか？</p>
            <p className="guide-speech short-speech">うん、登録して</p>
          </div>
        </div>
        <Screen name="orders" caption="MCP経由で注文を登録した画面。会計と名前は架空の例です。" />
      </div>
      <nav className="guide-jumps" aria-label="設定と使い方">
        <a href="#connect">接続手順</a><a href="#order">依頼文</a><a href="#disconnect">解除</a><a href="#trouble">困ったとき</a>
      </nav>
      <AiSetup />
      <section className="guide-pair consent-example">
        <div>
          <h3>3. warimeshiで許可する操作を確認</h3>
          <p>GoogleかLINEでログインします。連携の画面では、次の3点を確認してください。</p>
          <ul className="guide-list">
            <li>接続を始めたアプリの名前と、連携後の戻り先が合っているか</li>
            <li>使いたいテーブルに参加しているアカウントか</li>
            <li>会計の読み取り、注文の変更、精算の確定など、どの操作を許可するか</li>
          </ul>
          <p>内容に同意したら「許可する」を押します。心当たりのない接続は「許可しない」を選んでください。</p>
          <p className="note mt-3">連携したアプリは、あなたの権限の範囲で参加中の複数のテーブルにアクセスできます。アプリが取得した情報は提供元に渡ります。</p>
          <FirstCheck />
        </div>
        <Screen name="consent" caption="架空のアプリによる許可画面。戻り先や操作は連携先ごとに変わります。" />
      </section>
      <section id="order" className="guide-section" aria-labelledby="order-title">
        <h2 id="order-title">どう頼む？</h2>
        <p>テーブルを選んだら、名前や金額を自分の注文に書き換えて送ってください。テーブルの「AIで記録」なら、日付とテーブル名が入った依頼文をコピーできます。</p>
        <div className="guide-pair prompt-pair">
          <Examples />
          <div className="photo-example" role="group" aria-label="撮影するレシートの例">
            <div className="receipt guide-ticket">
              <p className="font-semibold text-center">お会計</p>
              <div className="receipt-line">
                <div className="receipt-row"><span>焼きおにぎり</span><span>600円</span></div>
                <p className="note">300円 × 2</p>
                <div className="receipt-row"><span>だし巻き卵</span><span>650円</span></div>
                <p className="note">650円 × 1</p>
              </div>
              <div className="receipt-row receipt-line"><strong>合計</strong><strong>1,250円</strong></div>
            </div>
            <h3>写真を送る前に</h3>
            <p>品名・数量・金額と合計が一緒に読めるように撮ります。カード番号や個人情報は隠してください。</p>
            <h3 className="mt-5">登録前に確かめること</h3>
            <p>テーブル名と日付、誰の注文か、数量、合計を照らし合わせます。すでに入力した品があれば、重複する分を除いてもらいます。</p>
            <Link href="/guide#photo" className="action-link">LINEから写真を渡す方法<ArrowRight size={16} aria-hidden /></Link>
          </div>
        </div>
      </section>
      <section id="disconnect" className="guide-section guide-pair">
        <div>
          <h2>連携を解除する</h2>
          <p>「設定」の「連携中のAIアプリ」で、対象のアプリ名と許可した操作を確認します。「連携を解除」を押して、確認画面で「解除する」を選びます。</p>
          <p className="mt-3">warimeshiに登録した注文は残ります。AIアプリに送った会話や写真を消すときは、そちらの履歴も確認してください。</p>
          <Link href="/settings#apps" className="action-link">連携中のAIアプリを見る<ArrowRight size={16} aria-hidden /></Link>
        </div>
        <Screen name="settings" caption="解除するアプリの名前を確認してください。" />
      </section>
      <section id="trouble" className="guide-section">
        <h2>うまくいかないとき</h2>
        <dl className="guide-faq">
          <dt>テーブルが見つからない</dt>
          <dd>連携したアカウントで<Link href="/group" className="guide-text-link">テーブル一覧</Link>を開きます。ゲストや別のアカウントで参加していないか、日付やテーブル名が合っているかを確認してください。</dd>
          <dt>会計が読めても注文を登録できない</dt>
          <dd>設定で「会計・注文・参加者を変更する」が許可されているか確認します。AIアプリのプランや管理者の設定によっても書き込みが制限されます。</dd>
          <dt>新しい操作が出てこない</dt>
          <dd>ChatGPTでは「Plugins」のwarimeshiで「Refresh」を押して、新しいチャットを開きます。Claudeではチャットの「＋」からコネクタが有効か確認し、必要なら再接続します。</dd>
          <dt>注文を間違えた</dt>
          <dd>テーブルの「注文」で明細を押すと修正できます。同じ写真を送り直す前に、登録済みの注文を確認してください。</dd>
        </dl>
        <Link href="/contact" className="action-link">問い合わせる<ArrowRight size={16} aria-hidden /></Link>
      </section>
    </main>
  </>
}
