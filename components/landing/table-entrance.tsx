import { hasActiveAiConnection } from "@/lib/oauth/server"
import { AiNotice } from "./ai-notice"
import { noticePreference } from "./notice-preference"
import { ConnectChoices } from "@/components/guide/ai-connect"
import Link from "next/link"
import { ChevronRight, Plus } from "lucide-react"
import { PhotoArt } from "@/components/layout/illustrations"
import { JoinSection } from "./join-section"

export function TableEntrance({ compact = false }: { compact?: boolean }) {
  return (
    <div className="entry-actions">
      <Link href="/group/create" className={compact ? "outline-action" : "main-action"}>
        <Plus size={19} aria-hidden />
        テーブルを作る
      </Link>
      <JoinSection />
    </div>
  )
}

export async function AiEntrance() {
  const { accountId, preference, hidden } = await noticePreference("ai")
  if (hidden) return null
  let connected = false
  if (accountId) {
    try {
      connected = await hasActiveAiConnection(accountId)
    } catch {
      return null
    } // A nonessential prompt must never block the table list.
  }
  return (
    <AiNotice key={preference} signedIn={!!accountId} preference={preference}>
      {!connected && (
        <div className="entry-card">
          <Link className="entry-about" href="/guide/ai">
            <PhotoArt />
            <div>
              <strong>
                写真や会話から記録
                <ChevronRight size={16} aria-hidden />
              </strong>
              <span>「健太に450円のハイボールを2杯」</span>
              <span>
                健太 ハイボール × 2 <b className="ml-2">900円</b>
              </span>
            </div>
          </Link>
          <ConnectChoices />
        </div>
      )}
    </AiNotice>
  )
}
