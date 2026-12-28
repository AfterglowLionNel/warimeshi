import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { privatePage } from "@/lib/page-metadata"
import "./privacy.css"

export const metadata = privatePage("データの取り扱い")

export default function PrivacyPage() {
  const days = Number(process.env.MCP_AUDIT_RETENTION_DAYS || 90)
  return (
    <>
      <SiteHeader active="/menu" />
      <main className="work-width data-guide">
        <Link className="plain-action mb-2" href="/menu">
          <ArrowLeft size={16} aria-hidden />
          その他
        </Link>
        <h1 className="page-title">データの取り扱い</h1>
        <div className="data-columns">
          <nav aria-label="このページの目次">
            <a href="#local">端末での保存</a>
            <a href="#group">テーブルと共有リンク</a>
            <a href="#account">ゲストと会員</a>
            <a href="#apps">AIアプリとLINE</a>
            <a href="#analytics">利用状況の計測</a>
            <a href="#delete">記録の削除</a>
          </nav>
          <div>
            <section id="local">
              <h2>端末での保存</h2>
              <p>
                ソロの注文やメモは、使ったブラウザーに保存します。このデータを消去すると復元できません。
              </p>
              <p>
                通常の割り勘計算と、単独で使うタクシー割り勘の入力は保存しません。テーブルから開いたタクシー割り勘は、保存を選ぶと参加者に共有されます。
              </p>
              <p>
                「写真や会話から記録」「LINEからも使える」の案内を閉じると、同じブラウザーでの非表示設定をCookieに1年間保存します。
              </p>
              <p>
                作成途中のテーブルや注文、保存に失敗したソロのメモなどは、再開できるように今のタブに一時保存します。保存が完了した下書きは消去します。
              </p>
            </section>
            <section id="group">
              <h2>テーブルと共有リンク</h2>
              <p>
                グループでは、表示名、参加情報、注文、メニュー、金額、支払い状況、タクシーの計算をサーバーに保存し、参加者と共有します。参加者はゲストも含めて、お互いの注文や共有メニューを編集できます。
              </p>
              <p>
                幹事が入力した送金アプリのIDや振込先などの受け取り先は、参加者や、参加者が連携したAIアプリにも表示されます。
              </p>
              <h3>記録のリンクを発行した場合</h3>
              <p>
                リンクを知っている人はログインせずに、会計名、日付、表示名、注文の内訳、金額、支払い状況、受け取り先を確認できます。検索結果に表示しないよう設定しています。
              </p>
              <p>
                アーカイブ後にテーブルを開けるのは幹事だけです。発行済みの記録リンクはアーカイブ後も使えます。公開を終えるときは、幹事がリンクの共有を停止してください。
              </p>
            </section>
            <section id="account">
              <h2>ゲストと会員</h2>
              <p>
                ゲストの認証にはCookieと端末の保存領域を使います。有効期限は発行から30日です。会員でログアウトしても、同じブラウザーのゲスト情報やソロの記録は残ります。
              </p>
              <p>
                会員のログインにはGoogleまたはLINEの認証を使います。識別子、提供された名前やメールアドレスなどでアカウントを区別します。warimeshiに各サービスのパスワードを入力する必要はありません。
              </p>
            </section>
            <section id="apps">
              <h2>AIアプリとLINE</h2>
              <h3>ChatGPTやClaudeと連携した場合</h3>
              <p>
                会員は、接続時に許可した範囲で、AIアプリからテーブルを確認したり、注文や会計を更新したりできます。ゲストは連携できません。
              </p>
              <p>
                参加中の会計名、日付、参加者の表示名、品名、金額、精算・支払い状況、受け取り先、招待リンクなどがAIアプリの提供元に送られます。ほかの参加者の名前や注文も含まれます。メールアドレスやログイン用の認証情報は渡しません。
              </p>
              <p>
                連携を解除しても、登録した注文や会計は残ります。AIアプリに渡した写真や会話の取り扱いは各提供元の条件に従います。
              </p>
              <Link href="/settings#apps" className="action-link">
                AIアプリの確認・解除
              </Link>
              <h3>LINE公式アカウントで使う場合</h3>
              <p>
                LINEの利用者IDと表示名を受け取り、会員と結び付けます。LINEログインと同じアカウントとして扱います。グループで使った場合は、グループIDとボタンを押した人の表示名を受け取ります。
              </p>
              <p>
                幹事がLINEグループにつないだ会計の注文と精算内容は、グループ全員に表示されます。表示名、品名、金額、支払い状況、受け取り先も含まれます。
              </p>
              <p>
                トークで預かった写真は縮小して保存します。読み取れるのは送った本人が連携したAIアプリだけです。登録完了後に削除します。未登録の写真も24時間を過ぎると読み出せなくなり、順次削除します。
              </p>
              <h3>連携と操作の記録</h3>
              <p>
                連携したアプリ名、許可した操作と日時を保存します。AIアプリやLINEでどの会計に何をしたかの操作記録には、品名や金額を残しません。操作記録は
                {days}日を過ぎたものから順次削除します。
              </p>
            </section>
            <section id="analytics">
              <h2>利用状況の計測</h2>
              <p>
                運営が計測を有効にしたときは、同意した人の公開ページの利用状況をVercel Web
                Analyticsで計測します。個別の会計URLや入力内容、URLのクエリは送信しません。「計測設定」で拒否や同意の撤回ができます。
              </p>
            </section>
            <section id="delete">
              <h2>記録の削除</h2>
              <p>
                テーブルを削除すると、参加情報、注文、メニュー、受け取り先、支払い情報も削除されます。以前にメニュー画像から読み取った商品名、単価、処理状況も対象です。
              </p>
              <p>
                ログアウト、ゲストの期限切れ、アーカイブだけでは会計は消えません。サーバー上の会計には自動削除の期限を設けていません。
              </p>
              <Link href="/contact" className="action-link">
                記録の訂正・削除について問い合わせる
              </Link>
            </section>
          </div>
        </div>
      </main>
    </>
  )
}
