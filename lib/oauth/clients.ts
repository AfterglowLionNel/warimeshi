import "server-only"
import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { oauthClients } from "@/lib/db/schema"
import { randomToken, validRedirectUri } from "./config"

// クライアントの解決。事前登録・Client ID Metadata Documents（CIMD）・Dynamic Client Registration（DCR）に対応する。

export type OAuthClient = typeof oauthClients.$inferSelect

const CIMD_REFRESH_MS = 24 * 60 * 60 * 1000
const CIMD_MAX_BYTES = 64 * 1024

function cimdHostAllowed(host: string) {
  const list = (
    process.env.MCP_OAUTH_CIMD_HOSTS || "claude.ai,anthropic.com,claude.com,chatgpt.com,openai.com"
  )
    .split(",")
    .map(s => s.trim().toLowerCase())
    .filter(Boolean)
  return list.some(allowed => host === allowed || host.endsWith("." + allowed))
}

export function isCimdClientId(clientId: string) {
  try {
    const url = new URL(clientId)
    return url.protocol === "https:" && url.pathname !== "/"
  } catch {
    return false
  }
}

async function fetchCimd(
  clientId: string,
): Promise<{ name: string; redirectUris: string[] } | null> {
  const url = new URL(clientId)
  if (!cimdHostAllowed(url.hostname.toLowerCase())) return null
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
    headers: { Accept: "application/json" },
  }).catch(() => null)
  if (!response || response.status !== 200 || !response.body) return null
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > CIMD_MAX_BYTES) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  let doc: Record<string, unknown>
  try {
    doc = JSON.parse(Buffer.concat(chunks).toString("utf8"))
  } catch {
    return null
  }
  if (doc.client_id !== clientId) return null
  const redirectUris = Array.isArray(doc.redirect_uris)
    ? doc.redirect_uris.filter((v): v is string => typeof v === "string" && validRedirectUri(v))
    : []
  if (!redirectUris.length) return null
  const name =
    typeof doc.client_name === "string" && doc.client_name.trim()
      ? doc.client_name.trim().slice(0, 100)
      : url.hostname
  return { name, redirectUris }
}

export async function resolveClient(clientId: string): Promise<OAuthClient | null> {
  if (!clientId || clientId.length > 512) return null
  const [stored] = await db.select().from(oauthClients).where(eq(oauthClients.clientId, clientId))
  if (stored?.disabledAt) return null
  if (
    stored &&
    (stored.kind !== "cimd" ||
      (stored.metadataFetchedAt &&
        Date.now() - stored.metadataFetchedAt.getTime() < CIMD_REFRESH_MS))
  )
    return stored
  if (!isCimdClientId(clientId)) return stored ?? null
  const meta = await fetchCimd(clientId)
  if (!meta) return stored ?? null
  const values = {
    clientId,
    kind: "cimd",
    name: meta.name,
    redirectUris: meta.redirectUris,
    metadataFetchedAt: new Date(),
  }
  const [saved] = await db
    .insert(oauthClients)
    .values(values)
    .onConflictDoUpdate({
      target: oauthClients.clientId,
      set: { name: meta.name, redirectUris: meta.redirectUris, metadataFetchedAt: new Date() },
    })
    .returning()
  return saved
}

export function dcrEnabled() {
  return process.env.MCP_DCR_ENABLED === "1"
}

export async function registerClient(input: unknown) {
  if (!input || typeof input !== "object")
    return { error: "invalid_client_metadata", description: "JSON の本文が必要です" } as const
  const body = input as Record<string, unknown>
  const redirectUris = Array.isArray(body.redirect_uris)
    ? body.redirect_uris.filter((v): v is string => typeof v === "string")
    : []
  if (
    !redirectUris.length ||
    redirectUris.length > 10 ||
    redirectUris.some(v => !validRedirectUri(v))
  ) {
    return {
      error: "invalid_redirect_uri",
      description: "redirect_uris は https か loopback の URL にしてください",
    } as const
  }
  const method = body.token_endpoint_auth_method ?? "none"
  if (method !== "none")
    return {
      error: "invalid_client_metadata",
      description: "公開クライアント（token_endpoint_auth_method=none）だけに対応しています",
    } as const
  const name =
    typeof body.client_name === "string" && body.client_name.trim()
      ? body.client_name.trim().slice(0, 100)
      : "AI アプリ"
  const clientId = "wm_" + randomToken()
  const [client] = await db
    .insert(oauthClients)
    .values({ clientId, kind: "dcr", name, redirectUris })
    .returning()
  return { client } as const
}
