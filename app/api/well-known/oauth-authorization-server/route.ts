import { SCOPES, issuer } from "@/lib/oauth/config"
import { dcrEnabled } from "@/lib/oauth/clients"
import { disabled, json, preflight } from "@/lib/oauth/http"

// RFC 8414。公開クライアント（PKCE S256）だけに対応する。
export function GET() {
  const base = issuer()
  return (
    disabled() ??
    json({
      issuer: base,
      authorization_endpoint: base + "/api/oauth/authorize",
      token_endpoint: base + "/api/oauth/token",
      revocation_endpoint: base + "/api/oauth/revoke",
      ...(dcrEnabled() ? { registration_endpoint: base + "/api/oauth/register" } : {}),
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [...SCOPES, "offline_access"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    })
  )
}

export const OPTIONS = preflight
