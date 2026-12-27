import "server-only"
import { and, eq, exists, gt, inArray, isNull, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import {
  oauthAuthRequests,
  oauthClients,
  oauthCodes,
  oauthGrants,
  oauthTokens,
  users,
} from "@/lib/db/schema"
import { providerForRedirects } from "@/lib/ai-setup"
import {
  ACCESS_TOKEN_TTL_SEC,
  AUTH_CODE_TTL_SEC,
  AUTH_REQUEST_TTL_SEC,
  REFRESH_TOKEN_TTL_SEC,
  hashToken,
  issuer,
  mcpResource,
  parseScopes,
  randomToken,
  redirectMatches,
  sameResource,
  userAllowed,
  verifyPkce,
  type Scope,
} from "./config"
import { resolveClient } from "./clients"

// 認可コード（PKCE S256 のみ）と refresh token の発行・検証。トークンは平文で保存しない。

export type AuthorizeParams = {
  response_type?: string | null
  client_id?: string | null
  redirect_uri?: string | null
  code_challenge?: string | null
  code_challenge_method?: string | null
  scope?: string | null
  state?: string | null
  resource?: string | null
}

type Failure = {
  ok: false
  error: string
  description: string
  redirectable?: { redirectUri: string; state: string | null }
}

export async function createAuthRequest(
  params: AuthorizeParams,
): Promise<{ ok: true; requestId: string } | Failure> {
  const client = params.client_id ? await resolveClient(params.client_id) : null
  if (!client)
    return {
      ok: false,
      error: "invalid_client",
      description: "連携するアプリを確認できませんでした。",
    }
  const redirectUri =
    params.redirect_uri || (client.redirectUris.length === 1 ? client.redirectUris[0] : "")
  if (!redirectUri || !redirectMatches(client.redirectUris, redirectUri))
    return {
      ok: false,
      error: "invalid_request",
      description: "戻り先の URL が登録と一致しません。",
    }
  const redirectable = { redirectUri, state: params.state ?? null }
  if (params.response_type !== "code")
    return {
      ok: false,
      error: "unsupported_response_type",
      description: "response_type は code だけに対応しています。",
      redirectable,
    }
  if (
    params.code_challenge_method !== "S256" ||
    !params.code_challenge ||
    !/^[A-Za-z0-9\-_]{43}$/.test(params.code_challenge)
  ) {
    return {
      ok: false,
      error: "invalid_request",
      description: "PKCE（S256）が必要です。",
      redirectable,
    }
  }
  const scopes = parseScopes(params.scope)
  if (!scopes)
    return {
      ok: false,
      error: "invalid_scope",
      description: "対応していない権限が含まれています。",
      redirectable,
    }
  if (!sameResource(params.resource))
    return {
      ok: false,
      error: "invalid_target",
      description: "resource が warimeshi の MCP の URL と一致しません。",
      redirectable,
    }
  if (params.state && params.state.length > 1024)
    return {
      ok: false,
      error: "invalid_request",
      description: "state が長すぎます。",
      redirectable,
    }
  const scope = params.scope?.split(/\s+/).includes("offline_access")
    ? [...scopes, "offline_access"]
    : scopes
  const [row] = await db
    .insert(oauthAuthRequests)
    .values({
      clientId: client.clientId,
      redirectUri,
      codeChallenge: params.code_challenge,
      scope: scope.join(" "),
      resource: mcpResource(),
      state: params.state ?? null,
      expiresAt: new Date(Date.now() + AUTH_REQUEST_TTL_SEC * 1000),
    })
    .returning({ id: oauthAuthRequests.id })
  return { ok: true, requestId: row.id }
}

export async function loadAuthRequest(requestId: string) {
  const [row] = await db.select().from(oauthAuthRequests).where(eq(oauthAuthRequests.id, requestId))
  if (!row || row.consumedAt || row.expiresAt <= new Date()) return null
  const client = await resolveClient(row.clientId)
  if (!client) return null
  return { request: row, client }
}

function withParams(uri: string, params: Record<string, string | null | undefined>) {
  const url = new URL(uri)
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v)
  return url.toString()
}

export async function decideAuthRequest(requestId: string, userId: string, approve: boolean) {
  return db.transaction(async tx => {
    const [row] = await tx
      .select()
      .from(oauthAuthRequests)
      .where(eq(oauthAuthRequests.id, requestId))
      .for("update")
    if (!row || row.consumedAt || row.expiresAt <= new Date())
      return {
        ok: false as const,
        status: 410,
        error: "この連携の依頼は期限が切れました。AI アプリからもう一度接続してください。",
      }
    if (row.userId && row.userId !== userId)
      return { ok: false as const, status: 403, error: "別のアカウントで開かれた依頼です。" }
    await tx
      .update(oauthAuthRequests)
      .set({ consumedAt: new Date(), userId })
      .where(eq(oauthAuthRequests.id, requestId))
    if (!approve)
      return {
        ok: true as const,
        redirect: withParams(row.redirectUri, {
          error: "access_denied",
          error_description: "利用者が連携を許可しませんでした",
          state: row.state,
          iss: issuer(),
        }),
      }
    const [user] = await tx.select().from(users).where(eq(users.id, userId))
    if (!user || !userAllowed(user))
      return {
        ok: false as const,
        status: 403,
        error: "このアカウントでは AI アプリとの連携を使えません。",
      }
    // 同じ AI アプリをつなぎ直したときは、前の連携を外す。設定画面に古い連携が増え続けないようにする。
    await tx
      .update(oauthGrants)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(oauthGrants.userId, userId),
          eq(oauthGrants.clientId, row.clientId),
          isNull(oauthGrants.revokedAt),
        ),
      )
    const [grant] = await tx
      .insert(oauthGrants)
      .values({ userId, clientId: row.clientId, scope: row.scope, resource: row.resource })
      .returning()
    const code = randomToken()
    await tx.insert(oauthCodes).values({
      codeHash: hashToken(code),
      grantId: grant.id,
      redirectUri: row.redirectUri,
      codeChallenge: row.codeChallenge,
      expiresAt: new Date(Date.now() + AUTH_CODE_TTL_SEC * 1000),
    })
    return {
      ok: true as const,
      redirect: withParams(row.redirectUri, { code, state: row.state, iss: issuer() }),
    }
  })
}

async function issueTokens(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  grantId: string,
  scope: string,
) {
  const access = randomToken()
  const refresh = randomToken()
  const now = Date.now()
  await tx.insert(oauthTokens).values([
    {
      tokenHash: hashToken(access),
      grantId,
      kind: "access",
      expiresAt: new Date(now + ACCESS_TOKEN_TTL_SEC * 1000),
    },
    {
      tokenHash: hashToken(refresh),
      grantId,
      kind: "refresh",
      expiresAt: new Date(now + REFRESH_TOKEN_TTL_SEC * 1000),
    },
  ])
  await tx.update(oauthGrants).set({ lastUsedAt: new Date() }).where(eq(oauthGrants.id, grantId))
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SEC,
    refresh_token: refresh,
    scope,
  }
}

export type TokenResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; error: string; description: string; status?: number }

export async function exchangeCode(form: URLSearchParams): Promise<TokenResult> {
  const code = form.get("code"),
    verifier = form.get("code_verifier"),
    redirectUri = form.get("redirect_uri"),
    clientId = form.get("client_id")
  if (!code || !verifier || !clientId)
    return {
      ok: false,
      error: "invalid_request",
      description: "code・code_verifier・client_id が必要です",
    }
  if (!sameResource(form.get("resource")))
    return { ok: false, error: "invalid_target", description: "resource が一致しません" }
  return db.transaction(async tx => {
    const [row] = await tx
      .select()
      .from(oauthCodes)
      .where(eq(oauthCodes.codeHash, hashToken(code)))
      .for("update")
    if (!row)
      return { ok: false as const, error: "invalid_grant", description: "認可コードが無効です" }
    const [grant] = await tx
      .select()
      .from(oauthGrants)
      .where(eq(oauthGrants.id, row.grantId))
      .for("update")
    if (row.usedAt) {
      // 再利用は漏えいの兆候。連携ごと失効させる。
      await tx
        .update(oauthGrants)
        .set({ revokedAt: new Date() })
        .where(eq(oauthGrants.id, row.grantId))
      return { ok: false as const, error: "invalid_grant", description: "認可コードは使用済みです" }
    }
    await tx
      .update(oauthCodes)
      .set({ usedAt: new Date() })
      .where(eq(oauthCodes.codeHash, row.codeHash))
    if (!grant || grant.revokedAt || row.expiresAt <= new Date())
      return {
        ok: false as const,
        error: "invalid_grant",
        description: "認可コードの期限が切れています",
      }
    if (grant.clientId !== clientId)
      return { ok: false as const, error: "invalid_grant", description: "client_id が一致しません" }
    if (redirectUri && redirectUri !== row.redirectUri)
      return {
        ok: false as const,
        error: "invalid_grant",
        description: "redirect_uri が一致しません",
      }
    if (!verifyPkce(verifier, row.codeChallenge))
      return {
        ok: false as const,
        error: "invalid_grant",
        description: "PKCE の検証に失敗しました",
      }
    return { ok: true as const, body: await issueTokens(tx, grant.id, grant.scope) }
  })
}

export async function refreshTokens(form: URLSearchParams): Promise<TokenResult> {
  const refresh = form.get("refresh_token"),
    clientId = form.get("client_id")
  if (!refresh)
    return { ok: false, error: "invalid_request", description: "refresh_token が必要です" }
  if (!sameResource(form.get("resource")))
    return { ok: false, error: "invalid_target", description: "resource が一致しません" }
  return db.transaction(async tx => {
    const [row] = await tx
      .select()
      .from(oauthTokens)
      .where(and(eq(oauthTokens.tokenHash, hashToken(refresh)), eq(oauthTokens.kind, "refresh")))
      .for("update")
    if (!row)
      return { ok: false as const, error: "invalid_grant", description: "refresh token が無効です" }
    const [grant] = await tx
      .select()
      .from(oauthGrants)
      .where(eq(oauthGrants.id, row.grantId))
      .for("update")
    if (row.replacedAt) {
      await tx
        .update(oauthGrants)
        .set({ revokedAt: new Date() })
        .where(eq(oauthGrants.id, row.grantId))
      return {
        ok: false as const,
        error: "invalid_grant",
        description: "refresh token は使用済みです",
      }
    }
    if (!grant || grant.revokedAt || row.expiresAt <= new Date())
      return {
        ok: false as const,
        error: "invalid_grant",
        description: "連携の期限が切れたか解除されています",
      }
    if (clientId && clientId !== grant.clientId)
      return { ok: false as const, error: "invalid_grant", description: "client_id が一致しません" }
    const [user] = await tx.select().from(users).where(eq(users.id, grant.userId))
    if (!user || !userAllowed(user)) {
      await tx
        .update(oauthGrants)
        .set({ revokedAt: new Date() })
        .where(eq(oauthGrants.id, grant.id))
      return {
        ok: false as const,
        error: "invalid_grant",
        description: "このアカウントでは連携を使えません",
      }
    }
    await tx
      .update(oauthTokens)
      .set({ replacedAt: new Date() })
      .where(eq(oauthTokens.tokenHash, row.tokenHash))
    return { ok: true as const, body: await issueTokens(tx, grant.id, grant.scope) }
  })
}

export async function revokeToken(token: string) {
  const [row] = await db
    .select()
    .from(oauthTokens)
    .where(eq(oauthTokens.tokenHash, hashToken(token)))
  if (row)
    await db
      .update(oauthGrants)
      .set({ revokedAt: new Date() })
      .where(and(eq(oauthGrants.id, row.grantId), isNull(oauthGrants.revokedAt)))
}

export type Actor = { userId: string; grantId: string; clientId: string; scopes: Scope[] }

export async function verifyAccessToken(token: string): Promise<Actor | null> {
  if (!token || token.length > 200) return null
  const [row] = await db
    .select({ token: oauthTokens, grant: oauthGrants })
    .from(oauthTokens)
    .innerJoin(oauthGrants, eq(oauthTokens.grantId, oauthGrants.id))
    .where(and(eq(oauthTokens.tokenHash, hashToken(token)), eq(oauthTokens.kind, "access")))
  if (
    !row ||
    row.grant.revokedAt ||
    row.token.expiresAt <= new Date() ||
    row.grant.resource !== mcpResource()
  )
    return null
  const [user] = await db.select().from(users).where(eq(users.id, row.grant.userId))
  if (!user || !userAllowed(user)) return null
  if (!row.grant.lastUsedAt || Date.now() - row.grant.lastUsedAt.getTime() > 60_000) {
    await db
      .update(oauthGrants)
      .set({ lastUsedAt: new Date() })
      .where(eq(oauthGrants.id, row.grant.id))
  }
  return {
    userId: row.grant.userId,
    grantId: row.grant.id,
    clientId: row.grant.clientId,
    scopes: parseScopes(row.grant.scope) ?? [],
  }
}

// Approval alone does not mean a connection completed. A usable refresh
// token keeps a connected account active after its short access token expires.
function activeConnection() {
  return and(
    eq(oauthGrants.resource, mcpResource()),
    exists(
      db
        .select({ one: sql`1` })
        .from(oauthTokens)
        .where(
          and(
            eq(oauthTokens.grantId, oauthGrants.id),
            inArray(oauthTokens.kind, ["access", "refresh"]),
            isNull(oauthTokens.replacedAt),
            gt(oauthTokens.expiresAt, new Date()),
          ),
        ),
    ),
  )
}

export async function hasActiveAiConnection(userId: string) {
  const [row] = await db
    .select({ id: oauthGrants.id })
    .from(oauthGrants)
    .where(and(eq(oauthGrants.userId, userId), isNull(oauthGrants.revokedAt), activeConnection()))
    .limit(1)
  return !!row
}

export async function listGrants(userId: string) {
  const rows = await db
    .select({
      id: oauthGrants.id,
      scope: oauthGrants.scope,
      createdAt: oauthGrants.createdAt,
      lastUsedAt: oauthGrants.lastUsedAt,
      name: oauthClients.name,
      redirects: oauthClients.redirectUris,
      active: sql<boolean>`${activeConnection()}`,
    })
    .from(oauthGrants)
    .innerJoin(oauthClients, eq(oauthClients.clientId, oauthGrants.clientId))
    .where(and(eq(oauthGrants.userId, userId), isNull(oauthGrants.revokedAt)))
  return rows.map(({ redirects, ...grant }) => ({
    ...grant,
    provider: providerForRedirects(redirects),
  }))
}

export async function revokeGrant(userId: string, grantId: string) {
  const updated = await db
    .update(oauthGrants)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(oauthGrants.id, grantId),
        eq(oauthGrants.userId, userId),
        isNull(oauthGrants.revokedAt),
      ),
    )
    .returning({ id: oauthGrants.id })
  return updated.length > 0
}
