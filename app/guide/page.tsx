import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { AiEntrance } from "@/components/landing/table-entrance"
import { CheersArt, TaxiArt } from "@/components/layout/illustrations"
import { publicPage } from "@/lib/page-metadata"
import "./guide.css"

export const metadata = publicPage("/guide", "使い方・注文の記録からお会計まで",
  "グループでの注文と精算、タクシー割り勘、LINEでのテーブル参加、ChatGPTやClaudeでレシートを読み取る手順を紹介します。")

const lineMenu = [
  ["注文する", "保存したメニューを選ぶか、品名・単価・数量を入力します。"],
  ["画像から追加", "写真を選ぶか撮影して、AIアプリに渡します。"],
  ["注文履歴", "注文した人と品名、1人ずつの注文額、合計を確認します。"],
  ["精算", "誰にいくら送るかを確認します。お金を渡したら「支払い済みにする」を押します。"],
  ["招待する", "「友だちを選ぶ」で招待リンクを友だちやグループに送れます。"],
  ["テーブル変更", "テーブルを選び直したり、新しく作ったりできます。幹事は編集や削除もできます。"],
  ["その他", "AI連携の設定や、この使い方を開けます。"],
]

export default function GuidePage() {
  return <>
    <SiteHeader active="/menu" />
    <main className="work-width wm-guide">
      <div className="guide-pair">
        <div>
          <div className="page-heading"><h1>使い方</h1><CheersArt /></div>
          <p>飲み会ごとに、みんなで注文を記録する「テーブル」を1つ作ります。参加者がそれぞれ入力すると、合計が全員の画面に反映されます。</p>
          <nav className="topic-links" aria-label="使い方の目次">
            <a href="#group">注文と会計</a><a href="#taxi">タクシー</a><a href="#line">LINE</a>
            <a href="#photo">写真で登録</a><a href="#trouble">困ったとき</a>
          </nav>
        </div>
        <AiEntrance />
      </div>
      <div className="guide-pair guide-section">
        <section id="group">
          <h2>注文からお会計まで</h2>
          <ol className="guide-steps">
            <li>「<Link href="/group/create">テーブルを作る</Link>」で、会の名前、日付、自分の名前を入れます。お通しとテーブルチャージは1人分の金額を入れます。途中参加の人にも自動で加算されます。</li>
            <li>「招待」か「参加者を追加」を押し、QRコードを見せるかリンクを送ります。招待された人はリンクを開くか、<Link href="/group">グループ</Link>の「招待から参加」を使います。端末を使わない人は「名前で追加」を選びます。</li>
            <li>「注文を追加」で品名、単価、数量を入れます。料理を分けたときは「シェア」を押し、食べた人を選びます。</li>
            <li>幹事は「お会計」で店に払う人と割り方を決めます。各自の負担額を確認し、「会計を確定」を押します。</li>
            <li>自分の支払い先と金額を確認します。お金を渡したらチェックを付けます。幹事はLINEや画像でも内訳を共有できます。</li>
          </ol>
          <Link href="/group" className="action-link">テーブルを開く<ArrowRight size={16} /></Link>
        </section>
        <div>
          <section id="taxi">
            <div className="flex justify-between gap-4 items-center"><h2>タクシー割り勘</h2><div className="w-24"><TaxiArt /></div></div>
            <p>途中で降りる人がいるときは、降りる順に「前の場所からの距離」と「降りる人数」を入れます。各区間の料金を、その区間に乗っていた人で割ります。同じ場所で降りるときはメーター料金と人数だけで計算できます。</p>
            <p className="mt-3">1円の差が出たら、その場所で何人がいくら払うかを分けて表示します。「立て替えた人」を選ぶと、ほかの人から受け取る合計も分かります。</p>
            <p className="mt-3">テーブルに残すときは「お会計」の「タクシー代を記録」から開き、「この計算を保存」を押します。飲食代とは別の記録です。</p>
            <Link href="/taxi" className="action-link">タクシー代を計算する<ArrowRight size={16} /></Link>
          </section>
          <section className="mt-6">
            <h2>自分だけで使う</h2>
            <p><Link className="guide-text-link" href="/calc">割り勘計算</Link>は、合計と人数が分かればすぐに使えます。自分が頼んだ分を記録するときは<Link className="guide-text-link" href="/solo">ソロ注文メモ</Link>を開きます。メモはこのブラウザーに保存されます。</p>
          </section>
        </div>
      </div>
      <section id="line" className="guide-section">
        <h2>LINEで使う</h2>
        <div className="guide-pair">
          <div>
            <h3>友だちに追加する</h3>
            <p>warimeshi（@724rxwqu）を友だちに追加し、トークのカードで「はじめて使う」を押します。</p>
            <a className="action-link" href="https://line.me/R/ti/p/%40724rxwqu" rel="noreferrer" target="_blank">友だちに追加する<ArrowRight size={16} /></a>
            <h3 className="mt-4">いつものテーブルを表示する</h3>
            <ol className="guide-steps">
              <li>「テーブル変更」から「テーブルを表示」を選び、サイトでログインします。</li>
              <li>「LINEにも表示する」を押し、トークに戻ったら入力された文をそのまま送ります。</li>
              <li>届いたカードで「表示する」を押します。</li>
            </ol>
            <h3 className="mt-5">グループで使う</h3>
            <p>LINEグループにwarimeshiを招待します。幹事が「わりめし」と送り、使うテーブルを選んでください。参加者はカードの「参加する」を押します。</p>
            <p className="note mt-2">グループ全員に注文した人と品名が見えます。もう一度カードを出すときも「わりめし」と送ります。</p>
          </div>
          <div>
            <h3>トーク下部のメニュー</h3>
            <dl className="line-functions">{lineMenu.map(([name, description]) =>
              <div key={name}><dt>{name}</dt><dd>{description}</dd></div>)}</dl>
          </div>
        </div>
      </section>
      <section id="photo" className="guide-section">
        <h2>LINEの写真をAIで注文にする</h2>
        <p>初回は、LINEで使うテーブルと同じアカウントで<Link className="guide-text-link" href="/guide/ai#connect">ChatGPTかClaudeをつないでください</Link>。</p>
        <ol className="guide-steps max-w-2xl mt-4">
          <li>「画像から追加」を押し、メニューやレシートを撮影するか、端末の写真を選んで送ります。グループでは先に「レシートを登録」を押します。</li>
          <li>届いたカードで「ChatGPTで登録」か「Claudeで登録」を選び、AIアプリで依頼文を送ります。</li>
          <li>品名、金額、注文した人とテーブルを確認し、合っていれば登録を頼みます。登録後はLINEやテーブルの注文履歴で確認できます。</li>
        </ol>
        <p className="note">warimeshiがLINEから預かる写真は1人20枚までです。登録完了後に削除されます。未登録でも24時間を過ぎると読み出せなくなり、順次削除されます。AIアプリの履歴は各サービスで管理してください。</p>
        <Link href="/guide/ai#connect" className="action-link">画像付きの接続手順を見る<ArrowRight size={16} /></Link>
      </section>
      <section id="trouble" className="guide-section">
        <h2>困ったとき</h2>
        <dl className="guide-faq">
          <dt>LINEにテーブルが出ない</dt><dd>「テーブル変更」で「テーブルを表示」を選んでください。<a href="#line" className="guide-text-link">アカウントをつなぐ手順</a>を確認できます。</dd>
          <dt>写真を送っても登録されない</dt><dd>AIアプリで確認を求められていないか、写真を送ってから24時間が過ぎていないかを確認してください。</dd>
          <dt>AIが注文を追加できない</dt><dd><Link href="/guide/ai#trouble" className="guide-text-link">AI連携の確認方法</Link>と、<Link href="/settings#apps" className="guide-text-link">許可した操作</Link>を確認してください。</dd>
          <dt>AIの連携を外したい</dt><dd><Link href="/guide/ai#disconnect" className="guide-text-link">連携の解除方法</Link>に沿って、設定から解除できます。</dd>
        </dl>
        <Link href="/contact" className="action-link mt-4">問い合わせる<ArrowRight size={16} /></Link>
      </section>
    </main>
  </>
}
