import NextAuth from "next-auth"
import Google from "next-auth/providers/google"
import Credentials from "next-auth/providers/credentials"
import { DrizzleAdapter } from "@auth/drizzle-adapter"
import { loginConfig } from "@/lib/auth/login-config"
import { db } from "@/lib/db"
import { users, accounts, sessions, verificationTokens } from "@/lib/db/schema"

// LINE OAuth Provider
function LineProvider(client: { clientId: string; clientSecret: string }) {
  return {
    id: "line",
    name: "LINE",
    type: "oauth" as const,
    authorization: {
      url: "https://access.line.me/oauth2/v2.1/authorize",
      params: { scope: "profile" },
    },
    token: {
      url: "https://api.line.me/oauth2/v2.1/token",
      async request({
        params,
        provider,
      }: {
        params: URLSearchParams
        provider: { clientId?: string; clientSecret?: string; token?: { url?: string } }
      }) {
        const response = await fetch(
          provider.token?.url ?? "https://api.line.me/oauth2/v2.1/token",
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              grant_type: "authorization_code",
              code: params.get("code") ?? "",
              redirect_uri: params.get("redirect_uri") ?? "",
              client_id: provider.clientId ?? "",
              client_secret: provider.clientSecret ?? "",
            }),
          },
        )
        const tokens = await response.json()
        // Return only access_token to skip ID token verification
        return { tokens: { access_token: tokens.access_token } }
      },
    },
    userinfo: {
      url: "https://api.line.me/v2/profile",
      async request({ tokens }: { tokens: { access_token?: string } }) {
        const res = await fetch("https://api.line.me/v2/profile", {
          headers: { Authorization: `Bearer ${tokens.access_token}` },
        })
        return await res.json()
      },
    },
    checks: ["state"] as ("state" | "pkce" | "none")[],
    profile(profile: {
      sub?: string
      name?: string
      email?: string
      picture?: string
      userId?: string
      displayName?: string
      pictureUrl?: string
    }) {
      return {
        id: profile.userId || profile.sub || "",
        name: profile.displayName || profile.name,
        email: profile.email || null,
        image: profile.pictureUrl || profile.picture,
      }
    },
    ...client,
  }
}

export const { handlers, auth, signOut } = NextAuth({
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  trustHost: true,
  logger: {
    // Adapter causes can include SQL parameters or OAuth credentials.
    error(error) {
      console.error("Authentication failed", { type: error.name })
    },
    warn(code) {
      console.warn("Authentication warning", { code })
    },
    debug() {},
  },
  session: {
    strategy: "jwt",
  },
  cookies: {
    pkceCodeVerifier: {
      name: "authjs.pkce.code_verifier",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
    state: {
      name: "authjs.state",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        maxAge: 900, // 15 minutes
      },
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        token.id = user.id
      }
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = (token.id as string) || (token.sub as string)
        session.user.name = session.user.name ?? (token.name as string | undefined)
        session.user.email = session.user.email ?? (token.email as string | undefined)
        session.user.image = session.user.image ?? (token.picture as string | undefined)
      }
      return session
    },
  },
  pages: {
    signIn: "/auth/login",
    error: "/auth/error",
  },
  providers: [
    // allowDangerousEmailAccountLinking は無効。
    // true にすると、攻撃者が同一 email で別 Provider のアカウントを作るだけで
    // 既存ユーザーのデータにログインできてしまう (NextAuth が明示的に "dangerous" と命名)。
    ...(loginConfig.google
      ? [
          Google({
            ...loginConfig.google,
            authorization: {
              params: {
                scope: "openid email",
                prompt: "select_account",
              },
            },
          }),
        ]
      : []),
    ...(loginConfig.line ? [LineProvider(loginConfig.line)] : []),
    // LINE の中で開いた画面（LIFF）からのログイン。LIFF の ID トークンを LINE で検証し、LINE ログインと同じ会員にする。
    ...(loginConfig.liffClientId
      ? [
          Credentials({
            id: "line-liff",
            name: "LINE",
            credentials: { idToken: {} },
            async authorize(credentials) {
              const idToken = typeof credentials?.idToken === "string" ? credentials.idToken : ""
              if (!loginConfig.liffClientId || !idToken || idToken.length > 4096) return null
              const res = await fetch(
                `${process.env.LINE_API_BASE || "https://api.line.me"}/oauth2/v2.1/verify`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/x-www-form-urlencoded" },
                  body: new URLSearchParams({
                    id_token: idToken,
                    client_id: loginConfig.liffClientId,
                  }),
                  signal: AbortSignal.timeout(10_000),
                },
              ).catch(() => null)
              if (!res?.ok) return null
              const claims = (await res.json()) as { sub?: string; name?: string }
              if (!claims.sub) return null
              const { findUserByLine, createLineUser, isLineUserId } =
                await import("@/lib/line/identity")
              const { lineAllowed } = await import("@/lib/line/config")
              if (!isLineUserId(claims.sub)) return null
              const existing = await findUserByLine(claims.sub)
              if (!lineAllowed(claims.sub, existing?.id ?? null)) return null
              const member = existing ?? (await createLineUser(claims.sub, claims.name ?? null))
              return { id: member.id, name: member.name }
            },
          }),
        ]
      : []),
  ],
})
