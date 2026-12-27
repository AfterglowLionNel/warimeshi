import { after, NextResponse } from "next/server"
import { lineChannel, lineEnabled } from "@/lib/line/config"
import { verifyLineSignature } from "@/lib/line/signature"
import { handleLineEvent, type LineEvent } from "@/lib/line/handlers"
import { readText } from "@/lib/security/read-json"

// LINE 公式アカウントの Webhook。本文は文字列のまま署名を照合し、すぐに 200 を返して処理は返したあとに行う。

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_BODY = 1_000_000

export async function POST(request: Request) {
  const channel = lineChannel()
  if (!lineEnabled() || !channel) return new NextResponse("Not Found", { status: 404 })
  const length = Number(request.headers.get("content-length") || 0)
  if (length > MAX_BODY) return new NextResponse("Payload Too Large", { status: 413 })
  const body = await readText(request, MAX_BODY)
  if (body === null) return new NextResponse("Payload Too Large", { status: 413 })
  if (!verifyLineSignature(body, request.headers.get("x-line-signature"), channel.secret))
    return new NextResponse("Unauthorized", { status: 401 })
  let events: LineEvent[]
  try {
    const parsed = JSON.parse(body) as { events?: LineEvent[] }
    events = Array.isArray(parsed.events) ? parsed.events.slice(0, 100) : []
  } catch {
    return new NextResponse("Bad Request", { status: 400 })
  }
  // 同じ人の出来事は届いた順に処理する。
  after(async () => {
    for (const event of events) await handleLineEvent(event)
  })
  return NextResponse.json({ ok: true })
}

export function GET() {
  return new NextResponse(lineEnabled() ? "Method Not Allowed" : "Not Found", {
    status: lineEnabled() ? 405 : 404,
  })
}
