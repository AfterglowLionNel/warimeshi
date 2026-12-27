import { NextResponse } from "next/server"
import { createAuthRequest } from "@/lib/oauth/server"
import { issuer } from "@/lib/oauth/config"
import { disabled } from "@/lib/oauth/http"
import { clientKey, rateLimit, rateLimitHeaders } from "@/lib/security/rate-limit"

// 認可要求を検証して保存し、同意画面へ送る。戻り先を確認できない誤りはリダイレクトせず画面に出す。
export async function GET(request: Request) {
  const off = disabled()
  if (off) return off
  const limit = await rateLimit(clientKey(request, "oauth-authorize"), { windowSec: 60, max: 30 })
  if (!limit.allowed)
    return new NextResponse("しばらく待ってからやり直してください。", {
      status: 429,
      headers: rateLimitHeaders(limit),
    })
  const p = new URL(request.url).searchParams
  const result = await createAuthRequest({
    response_type: p.get("response_type"),
    client_id: p.get("client_id"),
    redirect_uri: p.get("redirect_uri"),
    code_challenge: p.get("code_challenge"),
    code_challenge_method: p.get("code_challenge_method"),
    scope: p.get("scope"),
    state: p.get("state"),
    resource: p.get("resource"),
  })
  if (result.ok)
    return NextResponse.redirect(issuer() + "/oauth/consent/" + result.requestId, {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    })
  if (result.redirectable) {
    const url = new URL(result.redirectable.redirectUri)
    url.searchParams.set("error", result.error)
    url.searchParams.set("error_description", result.description)
    if (result.redirectable.state) url.searchParams.set("state", result.redirectable.state)
    url.searchParams.set("iss", issuer())
    return NextResponse.redirect(url.toString(), {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    })
  }
  return new NextResponse(`AI アプリとの連携を始められませんでした。${result.description}`, {
    status: 400,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  })
}
