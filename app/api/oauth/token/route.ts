import { exchangeCode, refreshTokens } from "@/lib/oauth/server"
import { oauthError } from "@/lib/oauth/config"
import { CORS_HEADERS, disabled, json, preflight, readForm } from "@/lib/oauth/http"
import { clientKey, rateLimit } from "@/lib/security/rate-limit"

// トークンの発行。各社のサーバーから呼ばれるため Origin の確認は使わず、PKCE と使い捨てのコードで守る。
export async function POST(request: Request) {
  const off = disabled()
  if (off) return off
  const limit = await rateLimit(clientKey(request, "oauth-token"), { windowSec: 60, max: 60 })
  if (!limit.allowed)
    return oauthError("slow_down", "しばらく待ってから再試行してください", 429, CORS_HEADERS)
  const form = await readForm(request)
  if (!form)
    return oauthError(
      "invalid_request",
      "application/x-www-form-urlencoded の本文が必要です",
      400,
      CORS_HEADERS,
    )
  const grantType = form.get("grant_type")
  const result =
    grantType === "authorization_code"
      ? await exchangeCode(form)
      : grantType === "refresh_token"
        ? await refreshTokens(form)
        : {
            ok: false as const,
            error: "unsupported_grant_type",
            description: "authorization_code と refresh_token だけに対応しています",
          }
  if (!result.ok)
    return oauthError(result.error, result.description, result.status ?? 400, CORS_HEADERS)
  return json(result.body, { headers: { Pragma: "no-cache" } })
}

export const OPTIONS = preflight
