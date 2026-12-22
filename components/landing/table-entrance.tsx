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
    <PhotoArt />
    <div>
      <strong>写真から注文を記録</strong>
      <span>ChatGPT・Claudeと連携する</span>
    </div>
    <ChevronRight size={19} aria-hidden />
  </Link>
}
