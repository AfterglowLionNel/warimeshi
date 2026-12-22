import Image from "next/image"
import Link from "next/link"
import { ArrowLeft, ArrowRight, Expand } from "lucide-react"
import { PhotoArt } from "@/components/layout/illustrations"
import { SiteHeader } from "@/components/layout/site-header"
import { Examples } from "./examples"
import { publicPage } from "@/lib/page-metadata"
import { AiSetup } from "./setup"
import "../guide.css"

export const metadata = publicPage("/guide/ai", "ChatGPT・Claudeで注文を記録する方法とMCPの接続手順",
  "レシートの写真や会話を注文にして、飲み会の割り勘に使う方法。ChatGPT・Claudeとwarimeshiをつなぐ手順、確認画面、依頼文の例、連携の解除を画像付きで紹介します。")

const screens = {
  orders: { height: 1246, alt: "金曜のごはんの注文タブ。みなとの焼きおにぎり2個が600円、あおいのだし巻き卵が650円、合計1,250円。" },
  consent: { height: 2128, alt: "サンプルAIの接続確認画面。戻り先、ログイン中のアカウント、許可する操作が並び、最後に許可する・許可しないのボタンがある。" },
  settings: { height: 710, alt: "設定の連携中のAIアプリ。アプリ名の右に連携を解除ボタンがあり、許可した日と操作が下に表示されている。" },
}

function Screen({ name, caption }: { name: keyof typeof screens; caption: string }) {
  const screen = screens[name]
  const path = "/guide/" + name + ".png"
  return <figure className={"guide-screen shot-" + name}>
    <a href={path} target="_blank" rel="noreferrer">
      <Image src={path} width={700} height={screen.height} alt={screen.alt} unoptimized />
      <span><Expand size={15} aria-hidden />拡大する</span>
    </a>
    <figcaption>{caption}</figcaption>
  </figure>
}

export default function AiGuide() {
  return <>
    <SiteHeader active="/guide/ai"><Link href="/guide"><ArrowLeft size={16} aria-hidden />使い方</Link></SiteHeader>
    <main className="work-width wm-guide ai-guide">
      <div className="ai-heading">
        <div>
          <h1 className="page-title">AIで注文を記録</h1>
          <p>ChatGPTやClaudeに送ったレシートの写真やメモから、MCP連携で注文を登録できます。</p>
        </div>
        <PhotoArt />
      </div>
      <nav className="guide-jumps" aria-label="AI連携の使い方">
        <a href="#connect">接続手順</a>
        <a href="#check">接続確認</a><a href="#order">依頼文の例</a><a href="#disconnect">解除</a><a href="#trouble">困ったとき</a>
      </nav>
      <AiSetup permission={<Screen name="consent" caption="warimeshiの許可画面。サンプルAIは架空のアプリです。実際の戻り先と許可する操作は接続先によって変わります。" />} />
      <section id="order" className="guide-section" aria-labelledby="order-title">
        <h2 id="order-title">写真や会話から注文を登録する</h2>
        <p>テーブルを選んだら、名前や金額を自分の注文に書き換えて送ってください。テーブルの「AIで記録」なら、日付とテーブル名が入った依頼文をコピーできます。</p>
        <Examples orders={<Screen name="orders" caption="テスト用のAI連携から登録した注文。焼きおにぎり2個とだし巻き卵1つで、合計1,250円です。" />} />
      </section>
      <section id="disconnect" className="guide-section guide-pair">
        <div>
          <h2>連携を解除する</h2>
          <p>「設定」の「連携中のAIアプリ」で、対象のアプリ名と許可した操作を確認します。「連携を解除」を押して、確認画面で「解除する」を選びます。</p>
          <p className="mt-3">warimeshiに登録した注文は残ります。AIアプリに送った会話や写真を消すときは、そちらの履歴も確認してください。</p>
          <Link href="/settings#apps" className="action-link">連携中のAIアプリを見る<ArrowRight size={16} aria-hidden /></Link>
        </div>
        <Screen name="settings" caption="解除するアプリの名前を確認してください。" />
      </section>
      <section id="trouble" className="guide-section">
        <h2>うまくいかないとき</h2>
        <dl className="guide-faq">
          <dt>追加するボタンがない</dt>
          <dd>ChatGPTはブラウザー版の「プラグイン」を開きます。職場や学校のアカウントでは作成権限を確認してください。Claudeで組織が追加済みなら、コネクタ一覧でwarimeshiの「接続」を選びます。</dd>
          <dt>「この接続依頼は使えません」と出る</dt>
          <dd>古い許可画面を閉じ、<a href="#connect" className="guide-text-link">AIアプリの設定</a>から接続をやり直してください。接続先の末尾が /api/mcp になっているかも確認してください。</dd>
          <dt>テーブルが見つからない</dt>
          <dd>連携したアカウントで<Link href="/group" className="guide-text-link">テーブル一覧</Link>を開きます。ゲストや別のアカウントで参加していないか、日付やテーブル名が合っているかを確認してください。</dd>
          <dt>会計が読めても注文を登録できない</dt>
          <dd>設定で「会計・注文・参加者を変更する」が許可されているか確認します。AIアプリのプランや管理者の設定によっても書き込みが制限されます。</dd>
          <dt>新しい操作が出てこない</dt>
          <dd>ChatGPTでは「プラグイン」のwarimeshiで「更新（Refresh）」を押して、新しいチャットを開きます。Claudeではチャットの「＋」からコネクタが有効か確認し、必要なら再接続します。</dd>
          <dt>注文を間違えた</dt>
          <dd>テーブルの「注文」で明細を押すと修正できます。同じ写真を送り直す前に、登録済みの注文を確認してください。</dd>
        </dl>
        <Link href="/contact" className="action-link">問い合わせる<ArrowRight size={16} aria-hidden /></Link>
      </section>
    </main>
  </>
}
