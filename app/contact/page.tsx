import { publicMetadata } from "@/lib/site"
import Link from "next/link"

export const metadata = publicMetadata("/contact", "お問い合わせ・削除依頼", "warimeshiへのお問い合わせ、登録情報の訂正・削除依頼について。")

export default function ContactPage() {
  const email = process.env.CONTACT_EMAIL?.trim()
  const available = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  return <main className="mx-auto max-w-2xl px-5 py-10 leading-8"><Link href="/" className="text-sm underline">ホームに戻る</Link><h1 className="mt-6 text-3xl font-bold leading-snug">お問い合わせ・削除依頼</h1>
    {available ? <p className="mt-8">不具合のご連絡や情報の訂正・削除のご依頼は、<a className="break-all underline" href={`mailto:${email}`}>{email}</a>へお送りください。</p> : <p className="mt-8">お問い合わせ窓口は現在準備中です。</p>}
    <p className="mt-5">ご連絡には、操作した日時、画面名、起きたことを添えてください。ログインのパスワードや招待パスワードは送らないでください。</p><p className="mt-5">ご自身で削除できる記録については、<Link href="/privacy" className="underline">データの保存・削除方法</Link>をご覧ください。</p>
  </main>
}
