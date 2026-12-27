import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { GroupInstructions } from "@/components/guide/group-instructions"
import { TaxiInstructions } from "@/components/guide/taxi-instructions"
import { CalcInstructions } from "@/components/guide/calc-instructions"
import { publicPage } from "@/lib/page-metadata"
import { HelpReader } from "./help-reader"
import "./guide.css"
import "./help.css"

export const metadata = publicPage(
  "/guide",
  "ヘルプ・warimeshiの使い方",
  "テーブルの招待から注文、お会計までの手順、タクシー割り勘の入力例、割り勘計算機、ソロ注文メモ、LINEやAIでの記録方法を案内します。",
)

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
  return (
    <>
      <SiteHeader active="/guide" />
      <HelpReader
        chapters={{
          group: (
            <>
              <h2 id="title-group" tabIndex={-1}>
                注文とお会計の使い方
              </h2>
              <GroupInstructions />
              <h3>参加受付が終了したら</h3>
              <p>
                通常はテーブルを作ってから12時間で受付が終わり、ホームから消えます。参加した人は「グループ」の一覧から開いて、注文や精算を続けられます。
              </p>
              <p>
                幹事はテーブルの設定で「参加と招待」から受付を再開できます。招待リンクの期限が切れたときは「更新して再開」を押し、新しいリンクを送ってください。
              </p>
              <Link href="/group" className="action-link">
                グループを開く
                <ArrowRight size={16} aria-hidden />
              </Link>
            </>
          ),
          taxi: (
            <>
              <h2 id="title-taxi" tabIndex={-1}>
                タクシー割り勘の使い方
              </h2>
              <TaxiInstructions />
              <h3>途中で降りる場所が3か所以上あるとき</h3>
              <p>
                「降りる場所を追加」を押し、降りる順番に前の場所からの距離と人数を入れます。高速料金など、全員で均等に割る費用はメーター料金と分けて入力します。
              </p>
              <h3>いくら返せばいいか確認する</h3>
              <p>
                「立て替えた人」を選ぶと、その人が受け取る合計額が出ます。たとえば上の例であかりさんが全額払った場合、たかしさんがあかりさんに600円を返します。
              </p>
              <p>
                1円単位で割り切れないときは、同じ場所で降りる人のうち何人が1円多く払うかを表示します。
              </p>
              <h3>グループに計算結果を残す</h3>
              <p>
                テーブルの「お会計」から「タクシー代を記録」を開きます。入力後に「この計算を保存」を押すと、飲食代と分けて記録できます。
              </p>
              <Link href="/taxi" className="action-link">
                タクシー割り勘を開く
                <ArrowRight size={16} aria-hidden />
              </Link>
            </>
          ),
          calc: (
            <>
              <h2 id="title-calc" tabIndex={-1}>
                割り勘計算機の使い方
              </h2>
              <CalcInstructions />
              <Link href="/calc" className="action-link">
                割り勘計算機を開く
                <ArrowRight size={16} aria-hidden />
              </Link>
            </>
          ),
          solo: (
            <>
              <h2 id="title-solo" tabIndex={-1}>
                ソロ注文メモの使い方
              </h2>
              <ol className="how-steps">
                <li>
                  <strong>自分の記録を作る</strong>
                  <p>
                    「新しい記録を始める」を押します。続きから始めるときは「前回の続き」から記録を開きます。
                  </p>
                </li>
                <li>
                  <strong>注文したものを加える</strong>
                  <p>
                    「注文を追加」で品名・単価・数量を入力します。追加した注文の合計が画面に表示されます。
                  </p>
                </li>
                <li>
                  <strong>後から見返す</strong>
                  <p>ソロの「履歴」で記録名、品名、日付から検索し、記録を開きます。</p>
                </li>
              </ol>
              <p className="help-tip">
                ソロの記録はこの端末のブラウザーに保存されます。ブラウザーのデータを消すと記録も消えます。ほかの端末で使いたいときは、ログインしてグループのテーブルを作ります。1人でも利用できます。
              </p>
              <Link href="/solo" className="action-link">
                ソロ注文メモを開く
                <ArrowRight size={16} aria-hidden />
              </Link>
            </>
          ),
          account: (
            <>
              <h2 id="title-account" tabIndex={-1}>
                ゲストの記録を引き継ぐ
              </h2>
              <ol className="how-steps">
                <li>
                  <strong>参加した端末で「その他」を開く</strong>
                  <p>
                    ゲストで使ったブラウザーの「ゲストの記録」から「ログインして引き継ぐ」を押します。
                  </p>
                </li>
                <li>
                  <strong>今後使うアカウントでログインする</strong>
                  <p>
                    GoogleまたはLINEを選びます。すでにログインしている場合は「設定」を開きます。
                  </p>
                </li>
                <li>
                  <strong>引き継ぐ先を確認する</strong>
                  <p>
                    設定画面でアカウントとテーブルの件数を確認します。引き継ぐとゲストには戻せません。完了したら「グループ」で一覧を確認します。
                  </p>
                </li>
              </ol>
              <p className="help-tip">
                引き継ぎが済む前に「ゲストを終了」を押したり、このブラウザーのデータを消したりすると、ゲストの記録が開けなくなります。ソロ注文メモは引き継ぎの対象外です。
              </p>
              <Link href="/menu" className="action-link">
                その他を開く
                <ArrowRight size={16} aria-hidden />
              </Link>
              <h3>名前を変える・ログアウトする</h3>
              <p>
                ログイン後、画面右上の「設定」でニックネームを入力して「保存」を押すと、次にテーブルに参加するときの名前が変わります。「ログアウト」も同じ設定画面にあります。
              </p>
            </>
          ),
          line: (
            <>
              <h2 id="title-line" tabIndex={-1}>
                LINEで使う
              </h2>
              <div className="line-help">
                <div>
                  <h3>友だちに追加する</h3>
                  <p>
                    warimeshi（@724rxwqu）を友だちに追加し、トークのカードで「はじめて使う」を押します。
                  </p>
                  <a
                    className="action-link"
                    href="https://line.me/R/ti/p/%40724rxwqu"
                    rel="noreferrer"
                    target="_blank"
                  >
                    友だちに追加する
                    <ArrowRight size={16} />
                  </a>
                  <h3 className="mt-4">いつものテーブルを表示する</h3>
                  <ol className="guide-steps">
                    <li>「テーブル変更」から「テーブルを表示」を選び、サイトでログインします。</li>
                    <li>
                      「LINEにも表示する」を押し、トークに戻ったら入力された文をそのまま送ります。
                    </li>
                    <li>届いたカードで「表示する」を押します。</li>
                  </ol>
                  <h3 className="mt-5">グループで使う</h3>
                  <p>
                    LINEグループにwarimeshiを招待します。幹事が「わりめし」と送り、使うテーブルを選んでください。参加者はカードの「参加する」を押します。
                  </p>
                  <p className="note mt-2">
                    グループ全員に注文した人と品名が見えます。もう一度カードを出すときも「わりめし」と送ります。
                  </p>
                </div>
                <div>
                  <h3>トーク下部のメニュー</h3>
                  <dl className="line-functions">
                    {lineMenu.map(([name, description]) => (
                      <div key={name}>
                        <dt>{name}</dt>
                        <dd>{description}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </>
          ),
          photo: (
            <>
              <h2 id="title-photo" tabIndex={-1}>
                LINEの写真をAIで注文にする
              </h2>
              <p>初回は、LINEで使うテーブルと同じアカウントでChatGPTかClaudeをつないでください。</p>
              <ol className="guide-steps max-w-2xl mt-4">
                <li>
                  「画像から追加」を押し、メニューやレシートを撮影するか、端末の写真を選んで送ります。グループでは先に「レシートを登録」を押します。
                </li>
                <li>
                  届いたカードで「ChatGPTで登録」か「Claudeで登録」を選び、AIアプリで依頼文を送ります。
                </li>
                <li>
                  品名、金額、注文した人とテーブルを確認し、合っていれば登録を頼みます。登録後はLINEやテーブルの注文履歴で確認できます。
                </li>
              </ol>
              <p className="note">
                warimeshiがLINEから預かる写真は1人20枚までです。登録完了後に削除されます。未登録でも24時間を過ぎると読み出せなくなり、順次削除されます。AIアプリの履歴は各サービスで管理してください。
              </p>
              <Link href="/guide/ai#connect" className="action-link">
                画像付きの接続手順を見る
                <ArrowRight size={16} />
              </Link>
            </>
          ),
          trouble: (
            <>
              <h2 id="title-trouble" tabIndex={-1}>
                困ったとき
              </h2>
              <dl className="guide-faq">
                <dt>ホームにテーブルが出ない</dt>
                <dd>
                  ホームには参加受付中のうち最新の1件が出ます。締め切った後も、参加済みのテーブルは
                  <Link className="guide-text-link" href="/group">
                    グループの一覧
                  </Link>
                  から開けます。ゲストで参加したときは同じブラウザーを使います。
                </dd>
                <dt>招待されたのに参加できない</dt>
                <dd>
                  受付はテーブルを作ってから12時間で締め切られます。幹事はテーブルの設定から受付を再開できます。リンクの期限が切れたときは、幹事に新しい招待を頼んでください。
                </dd>
                <dt>注文の金額や個数を間違えた</dt>
                <dd>
                  注文一覧で名前を絞り込み、その注文の鉛筆を押します。編集できないときは幹事に修正を頼んでください。
                </dd>
                <dt>LINEにテーブルが出ない</dt>
                <dd>
                  「テーブル変更」で「テーブルを表示」を選んでください。
                  <a href="#line" className="guide-text-link">
                    アカウントをつなぐ手順
                  </a>
                  を確認できます。
                </dd>
                <dt>写真を送っても登録されない</dt>
                <dd>
                  AIアプリで確認を求められていないか、写真を送ってから24時間が過ぎていないかを確認してください。
                </dd>
                <dt>AIが注文を追加できない</dt>
                <dd>
                  <Link href="/guide/ai#trouble" className="guide-text-link">
                    AI連携の確認方法
                  </Link>
                  と、
                  <Link href="/settings#apps" className="guide-text-link">
                    許可した操作
                  </Link>
                  を確認してください。
                </dd>
                <dt>AIの連携を外したい</dt>
                <dd>
                  <Link href="/guide/ai#disconnect" className="guide-text-link">
                    連携の解除方法
                  </Link>
                  に沿って、設定から解除できます。
                </dd>
              </dl>
              <Link href="/contact" className="action-link mt-4">
                問い合わせる
                <ArrowRight size={16} />
              </Link>
            </>
          ),
        }}
      />
    </>
  )
}
