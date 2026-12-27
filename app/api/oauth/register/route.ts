import { dcrEnabled, registerClient } from "@/lib/oauth/clients"
import { oauthError } from "@/lib/oauth/config"
import { CORS_HEADERS, disabled, json, preflight } from "@/lib/oauth/http"
import { readJson } from "@/lib/security/read-json"
import { clientKey, rateLimit } from "@/lib/security/rate-limit"

// Dynamic Client Registration（RFC 7591）。MCP_DCR_ENABLED=1 のときだけ受け付ける。
export async function POST(request: Request) {
  const off = disabled()
  if (off) return off
  if (!dcrEnabled())
    return oauthError("invalid_request", "クライアントの動的登録は無効です", 404, CORS_HEADERS)
  const limit = await rateLimit(clientKey(request, "oauth-register"), { windowSec: 3600, max: 20 })
  if (!limit.allowed)
    return oauthError("slow_down", "しばらく待ってから再試行してください", 429, CORS_HEADERS)
  const result = await registerClient(await readJson(request, 16_384))
  if ("error" in result)
    return oauthError(
      result.error ?? "invalid_client_metadata",
      result.description ?? "登録できませんでした",
      400,
      CORS_HEADERS,
    )
  const c = result.client!
  return json(
    {
      client_id: c.clientId,
      client_name: c.name,
      redirect_uris: c.redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      client_id_issued_at: Math.floor(c.createdAt.getTime() / 1000),
    },
    { status: 201 },
  )
}

export const OPTIONS = preflight
