import { privatePage } from "@/lib/page-metadata"
import { notFound } from "next/navigation"
import { liffId, lineEnabled } from "@/lib/line/config"
import { LiffGate } from "@/components/liff/liff-gate"

export const metadata = privatePage("LINEで招待を送る")
export const dynamic = "force-dynamic"

// 会計の招待を、LINE の友だちやグループを選んで送る画面。
export default function LiffInvitePage() {
  if (!lineEnabled() || !liffId()) notFound()
  return <LiffGate liffId={liffId()} mode="invite" />
}
