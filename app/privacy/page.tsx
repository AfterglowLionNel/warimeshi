import { publicMetadata } from "@/lib/site"
import Link from "next/link"

export const metadata = publicMetadata("/privacy", "プライバシーとデータの保存", "warimeshiの保存先、グループで共有される情報、ログイン・ゲスト情報、削除方法について。")

export default function PrivacyPage() {
  return <main className="mx-auto max-w-2xl px-5 py-10 leading-8">
    <Link href="/" className="text-sm underline">ホームに戻る</Link><h1 className="mt-6 text-3xl font-bold leading-snug">プライバシーとデータの保存</h1>
    <p className="mt-4 text-sm text-muted-foreground">更新日：2026年9月27日</p>
    <section className="mt-8 space-y-3"><h2 className="text-xl font-bold">メニュー画像の読み取り</h2><p>画像の読み取りを実行すると、選択した画像を画面に表示した解析サービスへ送信します。送信先は、運営者が設定するAI Gateway経由のOpenAI、またはさくらのAI Engineです。参加者名・招待情報は読み取りのために送信しません。</p><p>元画像はこのアプリのデータベースに保存しません。読み取った商品名・価格と処理状況は、再送時の確認のためテーブルに紐づけて保存します。確認して登録したメニューは参加者全員が閲覧・編集できます。会計全体を削除すると、これらの記録も削除されます。解析サービス側のデータの取扱いは各提供元の条件に従います。</p><p>作成途中のテーブル情報は、このブラウザーのタブ内に一時保存します。作成が完了すると下書きを消去します。</p></section>
    <section className="mt-8 space-y-3"><h2 className="text-xl font-bold">このブラウザーに保存するもの</h2><p>ソロの注文・会計名・メモは、利用中のブラウザーに保存します。他の端末には同期されません。ブラウザーのデータを削除すると、記録も削除されます。かんたん計算と、グループに接続していないタクシー計算の入力は、共有用サーバーへ保存しません。</p></section>
    <section className="mt-8 space-y-3"><h2 className="text-xl font-bold">グループで保存・共有するもの</h2><p>会計名、開催日、参加者の表示名、注文、割り勘の設定・負担額・支払い状況、グループから保存したタクシー計算はサーバーに保存し、参加者間で共有します。招待リンクや招待パスワードは、参加してほしい相手に共有してください。</p><p>アーカイブは幹事向けに会計を保管する機能です。データの削除ではありません。</p></section>
    <section className="mt-8 space-y-3"><h2 className="text-xl font-bold">ログインとゲスト</h2><p>Google・LINEから提供されるアカウント識別子、表示名、メールアドレス、プロフィール画像など、ログインに必要な情報を保存します。提供される項目はサービスや権限により異なります。メールアドレスは会計の参加者一覧に表示しません。</p><p>ゲストの利用を識別する情報はCookieとブラウザー内に保存します。ゲスト認証の有効期限は作成から30日です。会計データを30日後に自動削除する仕組みではありません。ブラウザーの保存情報を失うと、ゲストの記録へ戻れなくなることがあります。</p></section>
    <section className="mt-8 space-y-3"><h2 className="text-xl font-bold">外部サービスと任意の利用状況計測</h2><p>ログイン時には選択したGoogle・LINEと通信します。共有ボタンを操作すると、選択した共有先へ内訳や招待情報を渡します。サーバー保護のため、IPアドレスなどを使ったリクエスト数の制限と運用ログを利用します。</p><p>任意の利用状況計測を有効にする場合は、同意した後にのみVercel Web Analyticsを読み込みます。個別会計・招待URL・入力内容は計測対象にしません。画面下の「計測設定」からいつでも拒否・撤回できます。</p></section>
    <section className="mt-8 space-y-3"><h2 className="text-xl font-bold">訂正・削除</h2><p>ソロの記録は履歴画面から削除できます。グループの会計全体は幹事が一覧から削除できます。退出・参加者の削除では、その参加者の注文も削除されるため、内容を確認して操作してください。支払い済みの記録がある会計では、先に幹事と訂正内容を確認してください。</p><p>アカウントの情報や操作できない記録の訂正・削除については、<Link href="/contact" className="underline">お問い合わせ・削除依頼</Link>をご利用ください。</p></section>
  </main>
}
