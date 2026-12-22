import Link from "next/link"
import { BookOpen, ChevronRight, History, MessageCircle, MessagesSquare, Settings, type LucideIcon } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { TicketArt, PhotoArt } from "@/components/layout/illustrations"
import { publicPage } from "@/lib/page-metadata"

export const metadata = publicPage("/menu", "ソロ注文メモ・設定・使い方",
  "ソロの記録と履歴、アカウント設定、AIアプリの接続方法と解除、LINEでの使い方をまとめています。")

function Row({ href, label, icon: Icon }: { href: string; label: string; icon: LucideIcon }) {
  return <li className="fine-rule">
    <Link href={href} className="flex min-h-14 items-center gap-3 py-3 hover:text-primary">
      <Icon size={19} aria-hidden className="text-muted-foreground" /><span>{label}</span>
      <ChevronRight size={17} className="ml-auto shrink-0" aria-hidden />
    </Link>
  </li>
}

export default function MenuPage() {
  return <>
    <SiteHeader active="/menu" />
    <main className="work-width other-page">
      <h1 className="page-title mb-5">その他</h1>
      <nav aria-label="注文の記録">
        <Link href="/solo" className="flex items-center gap-3 pb-4 hover:text-primary">
          <div className="w-20 shrink-0"><TicketArt /></div>
          <div><strong className="title-2">ソロ注文メモ</strong><span className="line-note">自分の注文をこの端末に記録</span></div>
          <ChevronRight size={19} className="ml-auto shrink-0" aria-hidden />
        </Link>
        <ul><Row href="/solo/history" label="ソロの履歴" icon={History} /></ul>
      </nav>
      <Link className="ai-entrance my-5" href="/guide/ai">
        <div className="ai-example">
          <PhotoArt />
          <div><strong>AIで記録</strong><span>写真や会話から注文を追加</span></div>
        </div>
        <span className="ai-connect">ChatGPT・Claudeをつなぐ<ChevronRight size={16} aria-hidden /></span>
      </Link>
      <nav aria-label="設定と使い方">
        <ul>
          <Row href="/settings" label="アカウント設定" icon={Settings} />
          <Row href="/settings#apps" label="連携したAIアプリの確認・解除" icon={MessagesSquare} />
          <Row href="/guide" label="注文とお会計の使い方" icon={BookOpen} />
          <Row href="/guide#line" label="LINEで使う" icon={MessageCircle} />
        </ul>
      </nav>
    </main>
  </>
}
