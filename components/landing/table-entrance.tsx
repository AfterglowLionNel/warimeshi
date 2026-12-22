import Link from "next/link"
import { ChevronRight, Plus } from "lucide-react"
import { PhotoArt } from "@/components/layout/illustrations"
import { JoinSection } from "./join-section"

export function TableEntrance({ compact = false }: { compact?: boolean }) {
  return <div className="entry-actions">
    <Link href="/group/create" className={compact ? "outline-action" : "main-action"}>
      <Plus size={19} aria-hidden />テーブルを作る
    </Link>
    <JoinSection />
  </div>
}

export function AiEntrance() {
  return <Link href="/guide/ai" className="ai-entrance">
    <div className="ai-example">
      <PhotoArt />
      <div>
        <strong>写真や会話から記録</strong>
        <span>「健太に450円のハイボールを2杯」</span>
        <span>健太 ハイボール × 2 <b className="ml-2">900円</b></span>
      </div>
    </div>
    <div className="ai-connect">ChatGPT・Claudeをつなぐ<ChevronRight size={17} aria-hidden /></div>
  </Link>
}
