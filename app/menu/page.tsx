import Link from "next/link"
import {
  BookOpen,
  ChevronRight,
  History,
  MessageCircle,
  MessagesSquare,
  Settings,
  type LucideIcon,
} from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { TicketArt } from "@/components/layout/illustrations"
import { AiEntrance } from "@/components/landing/table-entrance"
import { LineEntrance } from "@/components/landing/line-entrance"
import { publicPage } from "@/lib/page-metadata"
import { indexIdentity } from "@/lib/services/table-index"
import { EndGuest } from "@/components/group/group-page-client"

export const metadata = publicPage(
  "/menu",
  "ソロ注文メモ・設定・使い方",
  "ソロの記録と履歴、アカウント設定、AIアプリの接続方法と解除、LINEでの使い方をまとめています。",
)

function Row({ href, label, icon: Icon }: { href: string; label: string; icon: LucideIcon }) {
  return (
    <li className="fine-rule">
      <Link href={href} className="flex min-h-14 items-center gap-3 py-3 hover:text-primary">
        <Icon size={19} aria-hidden className="text-muted-foreground" />
        <span>{label}</span>
        <ChevronRight size={17} className="ml-auto shrink-0" aria-hidden />
      </Link>
    </li>
  )
}

export default async function MenuPage() {
  const { accountId, guestCookie } = await indexIdentity()
  return (
    <>
      <SiteHeader active="/menu" />
      <main className="work-width other-page">
        <h1 className="page-title mb-5">その他</h1>
        <nav aria-label="注文の記録">
          <Link href="/solo" className="flex items-center gap-3 pb-4 hover:text-primary">
            <div className="w-20 shrink-0">
              <TicketArt />
            </div>
            <div>
              <strong className="title-2">ソロ注文メモ</strong>
              <span className="line-note">自分の注文を端末に保存</span>
            </div>
            <ChevronRight size={19} className="ml-auto shrink-0" aria-hidden />
          </Link>
          <ul>
            <Row href="/solo/history" label="ソロの履歴" icon={History} />
          </ul>
        </nav>
        <AiEntrance />
        <LineEntrance />
        <nav aria-label="設定と使い方">
          <ul>
            <Row href="/settings" label="アカウント設定" icon={Settings} />
            <Row href="/guide/ai" label="AI連携の使い方" icon={BookOpen} />
            <Row href="/settings#apps" label="連携したAIアプリの確認・解除" icon={MessagesSquare} />
            <Row href="/guide" label="ヘルプ" icon={BookOpen} />
            <Row href="/guide#line" label="LINEで使う" icon={MessageCircle} />
          </ul>
        </nav>
        {!accountId && guestCookie && (
          <section className="fine-rule pt-4">
            <h2 className="font-semibold">ゲストの記録</h2>
            <p className="line-note">
              別の端末で使うには、ログイン後に設定で記録を引き継いでください。
            </p>
            <div className="flex flex-wrap gap-x-4">
              <Link className="action-link" href="/auth/login?redirect=%2Fsettings%23guest">
                ログインして引き継ぐ
              </Link>
              <EndGuest />
            </div>
          </section>
        )}
      </main>
    </>
  )
}
