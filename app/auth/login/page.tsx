import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { SiteHeader } from "@/components/layout/site-header"
import { CheersArt, PhotoArt } from "@/components/layout/illustrations"
import { webLoginAvailable } from "@/lib/auth/login-config"
import { safeSitePath } from "@/lib/line/safe-path"
import { LoginButtons } from "./login-buttons"
import { signInMessage } from "../sign-in-message"

type Query = { redirect?: string; error?: string }

export default async function LoginPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { redirect, error } = await searchParams
  const to = safeSitePath(typeof redirect === "string" ? redirect : null) ?? "/group"
  const ai = to.startsWith("/oauth/consent/") || to.startsWith("/guide/ai")
  const line = to.startsWith("/line/link")
  const join = to.startsWith("/group/join/") || to === "/group/create"
  const guest = to === "/settings#guest"
  const canLogin = webLoginAvailable.google || webLoginAvailable.line

  return (
    <>
      <SiteHeader minimal>
        <Link href={ai ? "/guide/ai" : "/group"}>
          <ArrowLeft size={16} aria-hidden />
          {ai ? "AIで記録" : "グループ"}
        </Link>
      </SiteHeader>
      <main className="reading-width">
        <div className="page-heading">
          <h1>ログイン</h1>
          {ai ? <PhotoArt /> : <CheersArt />}
        </div>
        {canLogin ? (
          <>
            <p>
              {ai
                ? "AIで記録したいテーブルに参加しているアカウントでログインしてください。"
                : line
                  ? "LINEに表示したいテーブルに参加しているアカウントを選んでください。"
                  : guest
                    ? "ゲストの記録を引き継ぐアカウントでログインしてください。設定画面で内容を確認してから引き継げます。"
                    : join
                      ? "ログインすると、別の端末でもこのテーブルを開けます。"
                      : "別の端末でもテーブルの続きを開いたり、AIに注文の記録を頼んだりできます。"}
            </p>
            {typeof error === "string" && error && (
              <p className="form-error" role="alert">
                {signInMessage(error)}
              </p>
            )}
            <LoginButtons callbackUrl={to} available={webLoginAvailable} />
            <p className="note">初めての方は、選んだアカウントでwarimeshiに登録されます。</p>
          </>
        ) : (
          <>
            <p role="status">
              {process.env.NODE_ENV === "development"
                ? "この開発環境では、GoogleとLINEのログインが未設定です。"
                : "現在、ログインを利用できません。"}
            </p>
            {ai && <p className="line-note">AIと接続するにはログインが必要です。</p>}
            {line && <p className="line-note">LINEと連携するにはログインが必要です。</p>}
            {guest && (
              <p className="line-note">
                ゲストの記録は、ログインできるようになってからこのブラウザーで引き継げます。
              </p>
            )}
          </>
        )}
        <Link href="/privacy" className="action-link">
          データの取り扱い
        </Link>
        <section className="mt-6 fine-rule pt-5">
          {ai && canLogin ? (
            <>
              <h2 className="title-2">ゲストで参加した場合</h2>
              <p className="line-note">
                参加したブラウザーでログインし、設定からゲストの記録を引き継いでください。
              </p>
              <Link href="/auth/login?redirect=%2Fsettings%23guest" className="action-link">
                ログインして引き継ぐ
              </Link>
            </>
          ) : line && canLogin ? (
            <Link href="/guide#line" className="action-link">
              LINEで使う手順を見る
            </Link>
          ) : (
            <>
              <h2 className="title-2">ログインせずに使う</h2>
              <div className="flex flex-wrap gap-x-6 mt-1">
                <Link className="action-link" href={join ? to : "/group"}>
                  {join
                    ? to === "/group/create"
                      ? "ゲストで作る"
                      : "ゲストで参加"
                    : "グループ割り勘"}
                </Link>
                <Link className="action-link" href="/solo">
                  ソロ注文メモ
                </Link>
              </div>
            </>
          )}
        </section>
      </main>
    </>
  )
}
