import Image from "next/image"
import Link from "next/link"
import { ArrowRight, Expand } from "lucide-react"
import { PhotoArt } from "@/components/layout/illustrations"
import { SiteHeader } from "@/components/layout/site-header"
import { ImageViewer } from "./image-viewer"
import { publicPage } from "@/lib/page-metadata"
import { AiSetup } from "./setup"
import "../guide.css"
import "./guide-reader.css"
import "./demo/player.css"
import "./demo/parts.css"
import "./demo/connection.css"
import "./demo/chat.css"
import "./examples.css"

export const metadata = publicPage(
  "/guide/ai",
  "ChatGPT・Claudeで注文を記録する方法とMCPの接続手順",
  "レシートや会話から注文を記録したり、メニューを調べてボタンで追加したりできます。ChatGPT・Claudeとの会話例、接続と解除の手順を画像付きで紹介します。",
)

const screens = {
  consent: {
    width: 780,
    height: 1264,
    alt: "サンプルAIの接続確認画面。戻り先、ログイン中のアカウント、許可する操作が並び、最後に許可する・許可しないのボタンがある。",
  },
  settings: {
    width: 780,
    height: 856,
    alt: "設定の「AIアプリの連携」。サンプルAIの右に連携を解除ボタンがあり、許可した日と操作が下に表示されている。",
  },
}

function Screen({ name, caption }: { name: keyof typeof screens; caption: string }) {
  const screen = screens[name]
  const path = name === "settings" ? "/guide/ai-settings.png?v=2" : "/guide/consent.png?v=2"
  return (
    <figure className={"guide-screen shot-" + name}>
      <ImageViewer
        title={name === "consent" ? "連携の許可画面" : "連携の解除画面"}
        src={path}
        {...screen}
      >
        <Image
          src={path}
          width={screen.width}
          height={screen.height}
          alt={screen.alt}
          unoptimized
        />
        <span>
          <Expand size={15} aria-hidden />
          拡大する
        </span>
      </ImageViewer>
      <figcaption>{caption}</figcaption>
    </figure>
  )
}

export default function AiGuide() {
  return (
    <>
      <SiteHeader active="/guide/ai" />
      <main className="work-width wm-guide ai-guide">
        <AiSetup
          photo={<PhotoArt />}
          permission={
            <Screen
              name="consent"
              caption="「サンプルAI」のところに、接続するアプリの名前が表示されます。戻り先と許可する操作も、アプリによって変わります。"
            />
          }
          disconnect={
            <div className="chapter-pair">
              <div>
                <h2>連携を解除する</h2>
                <p>
                  「設定」の「AIアプリの連携」で、対象のアプリ名と許可した操作を確認します。「連携を解除」を押して、確認画面で「解除する」を選びます。
                </p>
                <p className="mt-3">
                  warimeshiに登録した注文は残ります。AIアプリに送った会話や写真を消すときは、そちらの履歴も確認してください。
                </p>
                <Link href="/settings#apps" className="action-link">
                  連携中のAIアプリを見る
                  <ArrowRight size={16} aria-hidden />
                </Link>
              </div>
              <Screen name="settings" caption="解除するアプリの名前を確認してください。" />
            </div>
          }
          trouble={
            <div className="guide-help">
              <h2>うまくいかないとき</h2>
              <dl className="guide-faq">
                <dt>注文のボタンが表示されない</dt>
                <dd>
                  メニューを保存してから「ボタンで選べる注文画面を開いて」と頼みます。画面表示に対応していないアプリでは、テーブルの「メニュー」を開くか、チャットで数量を伝えます。
                  <a className="guide-text-link" href="#pad">
                    注文の操作を試す
                  </a>
                </dd>
                <dt>AIアプリに接続先を追加できない</dt>
                <dd>
                  ChatGPTはブラウザー版の「プラグイン」を開きます。職場や学校のアカウントでは作成権限を確認してください。Claudeにログインしたら、
                  <a href="#claude" className="guide-text-link">
                    「Claudeに追加」
                  </a>
                  を押し直してください。入力欄が空のままなら
                  <a href="#claude-manual" className="guide-text-link">
                    手動で追加
                  </a>
                  できます。すでに追加済みなら一覧で「接続」を選びます。
                </dd>
                <dt>「この接続依頼は使えません」と出る</dt>
                <dd>
                  古い許可画面を閉じ、
                  <a href="#connect" className="guide-text-link">
                    AIアプリの設定
                  </a>
                  から接続をやり直してください。接続先の末尾が /api/mcp
                  になっているかも確認してください。
                </dd>
                <dt>テーブルが見つからない</dt>
                <dd>
                  連携したアカウントで
                  <Link href="/group" className="guide-text-link">
                    テーブル一覧
                  </Link>
                  を開きます。ゲストや別のアカウントで参加していないか、日付やテーブル名が合っているかを確認してください。
                </dd>
                <dt>会計が読めても注文を登録できない</dt>
                <dd>
                  設定で「会計・注文・参加者を変更する」が許可されているか確認します。AIアプリのプランや管理者の設定によっても書き込みが制限されます。
                </dd>
                <dt>新しい操作が出てこない</dt>
                <dd>
                  対応するアプリには変更を自動で知らせます。新しい操作が見つからないときは、ChatGPTの「プラグイン」でwarimeshiを更新し、変更内容を確認してください。Claudeでは「＋」のコネクタを確認します。
                </dd>
                <dt>注文を間違えた</dt>
                <dd>
                  テーブルの「注文」で明細を押すと修正できます。同じ写真を送り直す前に、登録済みの注文を確認してください。
                </dd>
              </dl>
              <Link href="/contact" className="action-link">
                問い合わせる
                <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          }
        />
      </main>
    </>
  )
}
