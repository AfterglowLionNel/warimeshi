import { SCOPES, issuer, mcpResource } from "@/lib/oauth/config"
import { disabled, json, preflight } from "@/lib/oauth/http"

// RFC 9728。/.well-known/oauth-protected-resource と、その後ろに /api/mcp を付けたパスから rewrites で来る。
export function GET() {
  return (
    disabled() ??
    json({
      resource: mcpResource(),
      authorization_servers: [issuer()],
      scopes_supported: [...SCOPES],
      bearer_methods_supported: ["header"],
      resource_name: "warimeshi",
      resource_documentation: issuer() + "/privacy",
    })
  )
}

export const OPTIONS = preflight
