import { createHash } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"

// Clients can distinguish connector releases without a manual version bump.
const catalog = createHash("sha256")
const toolFiles = readdirSync(new URL("lib/mcp/tools/", import.meta.url)).sort()
for (const path of [
  "lib/mcp/server.ts",
  ...toolFiles.map(name => `lib/mcp/tools/${name}`),
  "lib/mcp/compatibility.ts",
  "lib/mcp/widget/order-pad.generated.ts",
  "lib/utils/billing.ts",
  "lib/oauth/config.ts",
]) {
  catalog.update(readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n"))
}

const securityHeaders = [
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=()",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "no-referrer",
  },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  env: { MCP_CATALOG_REVISION: catalog.digest("hex").slice(0, 12) },
  // NextRequest normally converts 127.0.0.1 to localhost. Auth.js needs the
  // exact callback host registered with the provider and used for PKCE cookies.
  skipProxyUrlNormalize:
    URL.parse(process.env.AUTH_URL || process.env.NEXTAUTH_URL || "")?.hostname === "127.0.0.1",
  distDir: process.env.WARIMESHI_BUILD_DIR || ".next",
  // A local table flow revisits its APIs after one-minute rate-limit windows.
  // Keep webpack's dev entries warm across these waits, without caching responses.
  ...(process.env.NODE_ENV === "development" && {
    onDemandEntries: { maxInactiveAge: 5 * 60_000, pagesBufferLength: 10 },
  }),
  output: "standalone",
  images: {
    unoptimized: true,
  },
  // AI アプリとの連携（MCP）の発見用メタデータ。点で始まるフォルダーを使わず、API のルートへ回す。
  async rewrites() {
    return [
      {
        source: "/.well-known/oauth-protected-resource",
        destination: "/api/well-known/oauth-protected-resource",
      },
      {
        source: "/.well-known/oauth-protected-resource/:path*",
        destination: "/api/well-known/oauth-protected-resource",
      },
      {
        source: "/.well-known/oauth-authorization-server",
        destination: "/api/well-known/oauth-authorization-server",
      },
      {
        source: "/.well-known/oauth-authorization-server/:path*",
        destination: "/api/well-known/oauth-authorization-server",
      },
      {
        source: "/.well-known/openid-configuration",
        destination: "/api/well-known/oauth-authorization-server",
      },
    ]
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      ...["/sw.js", "/offline.html"].map(source => ({
        source,
        headers: [
          { key: "Cache-Control", value: "no-cache, must-revalidate" },
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      })),
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ]
  },
}

export default nextConfig
