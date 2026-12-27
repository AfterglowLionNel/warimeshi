import { createHash } from "node:crypto"
import { cookies } from "next/headers"
import { indexIdentity } from "@/lib/services/table-index"
import { hasActiveAiConnection } from "@/lib/oauth/server"
import { AiNotice } from "./ai-notice"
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
  const { accountId } = await indexIdentity()
  const key = accountId
    ? createHash("sha256")
        .update("ai-notice:" + accountId)
        .digest("hex")
        .slice(0, 16)
    : "guest"
  const preference = "wm_hide_ai_" + key
  if ((await cookies()).get(preference)?.value === "1") return null
  let connected = false
  if (accountId) {
    try {
      connected = await hasActiveAiConnection(accountId)
    } catch {
      return null
    } // A nonessential prompt must never block the table list.
  }
  return (
    <AiNotice key={key} signedIn={!!accountId} preference={preference}>
      {!connected && (
        <div className="ai-entrance">
          <Link className="ai-example" href="/guide/ai">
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
