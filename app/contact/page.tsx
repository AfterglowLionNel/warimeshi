import Link from "next/link"
import { ArrowLeft, ExternalLink } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { TicketArt } from "@/components/layout/illustrations"
import { publicPage } from "@/lib/page-metadata"

export const metadata = publicPage(
  "/contact",
  "お問い合わせ・記録の訂正と削除",
  "注文の訂正、会計やソロの記録の削除方法、warimeshiの運営へのお問い合わせ先を案内します。",
)

export default function ContactPage() {
  const value = process.env.CONTACT_URL || "https://forms.gle/Rz3XV9buKpJe3RP88"
  const contact = /^(https:\/\/|mailto:)/.test(value) ? value : null
  const mail = contact?.startsWith("mailto:")

  return (
    <>
      <SiteHeader active="/menu" />
      <main className="work-width contact-page">
        <Link className="plain-action mb-2" href="/menu">
          <ArrowLeft size={16} aria-hidden />
          その他
        </Link>
        <div className="page-heading">
          <h1>お問い合わせ</h1>
          <TicketArt />
        </div>
        <section>
          <h2 className="title-2 mb-2">運営に相談する</h2>
          <p>
            不具合やデータの訂正・削除については、画面名、発生した日時、困っていることをお知らせください。
          </p>
          <p className="line-note">
            招待リンクやパスワード、ログイン用のコード、振込先は書かないでください。
          </p>
          {contact ? (
            <a
              href={contact}
              className="main-action w-full mt-4"
              rel="noreferrer"
              target={mail ? undefined : "_blank"}
            >
              {mail ? "メールで問い合わせる" : "お問い合わせフォームを開く"}
              <ExternalLink size={17} aria-hidden />
              {!mail && <span className="sr-only">新しいタブ</span>}
            </a>
          ) : (
            <p className="mt-4">現在、運営へのお問い合わせ窓口は準備中です。</p>
          )}
        </section>
        <section className="fine-rule mt-7 pt-5">
          <h2 className="title-2">自分で訂正・削除する</h2>
          <h3 className="font-semibold mt-4">グループの記録</h3>
          <p className="mt-1">
            テーブルの「注文」で直したい明細を押すと、内容を変更・削除できます。支払い済みの会計やテーブル全体の削除は幹事にご相談ください。
          </p>
          <Link href="/group" className="action-link">
            テーブル一覧を開く
          </Link>
          <h3 className="font-semibold mt-4">ソロ注文メモ</h3>
          <p className="mt-1">
            記録を作ったブラウザーで履歴を開きます。ごみ箱を押すと、注文とメモをまとめて削除できます。
          </p>
          <Link href="/solo/history" className="action-link">
            ソロの履歴を開く
          </Link>
        </section>
      </main>
    </>
  )
}
