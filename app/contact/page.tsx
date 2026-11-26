import Link from "next/link"
export const metadata = { title: "お問い合わせ", alternates: { canonical: "/contact" } }
export default function ContactPage() {
  const value = process.env.CONTACT_URL || "https://forms.gle/Rz3XV9buKpJe3RP88"
  const contact = value && /^(https:\/\/|mailto:)/.test(value) ? value : null
  return <main className="mx-auto max-w-2xl space-y-5 p-6"><h1 className="text-2xl font-bold">お問い合わせ・訂正／削除依頼</h1>
    <p>共有会計の内容については、まずその会計の幹事に確認してください。注文の訂正、会計の更新、会計全体の削除はアプリから操作できます。</p>
    {contact ? <a className="inline-flex min-h-11 items-center underline" href={contact}>問い合わせ・訂正／削除依頼フォームを開く</a> : <p>運営者の受付窓口は準備中です。</p>}
    <p>運営者への依頼には、発生した画面・日時・問題の内容を記載してください。認証トークンや招待パスワードは記載しないでください。</p><Link className="underline" href="/privacy">データの取り扱い</Link>
  </main>
}
