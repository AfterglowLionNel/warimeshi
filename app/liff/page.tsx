import { privatePage } from "@/lib/page-metadata"
import { notFound } from "next/navigation"
import { liffId, lineEnabled } from "@/lib/line/config"
import { LiffGate } from "@/components/liff/liff-gate"

export const metadata = privatePage("LINEでテーブルを開く")
export const dynamic = "force-dynamic"

// LINE の中で開く画面（LIFF）の入口。LINE のアカウントでログインしてから、行き先（to）へ移る。
export default function LiffPage() {
  if (!lineEnabled() || !liffId()) notFound()
  return <LiffGate liffId={liffId()} mode="redirect" />
}
