import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { TalkArt } from "@/components/layout/illustrations"
import { LineFriend } from "@/components/line/line-friend"
import { LineNotice } from "./line-notice"
import { noticePreference } from "./notice-preference"

/** 公式LINEアカウントの案内。できることと、友だちに追加するボタンを出す。 */
export async function LineEntrance() {
  const { preference, hidden } = await noticePreference("line")
  if (hidden) return null
  return (
    <LineNotice key={preference} preference={preference}>
      <div className="entry-card line-entrance">
        <Link className="entry-about" href="/guide#line">
          <TalkArt />
          <div>
            <strong>
              LINEからも使える
              <ChevronRight size={16} aria-hidden />
            </strong>
            <span>トークで注文や精算ができます。</span>
          </div>
        </Link>
        <LineFriend />
      </div>
    </LineNotice>
  )
}
