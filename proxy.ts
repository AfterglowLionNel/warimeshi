import { NextResponse, type NextFetchEvent, type NextProxy } from "next/server"
import { auth } from "@/auth"

const PROTECTED_PREFIXES = ["/settings"]
const NO_STORE_PREFIXES = [
  "/auth",
  "/group",
  "/settings",
  "/solo",
  "/oauth",
  "/record",
  "/line",
  "/liff",
]

function buildCsp(nonce: string) {
  // ホワイトリスト方式: NODE_ENV が "development" のとき "だけ" 緩和する。
  // 未定義 / "test" / "production" など他の値はすべて本番扱いで strict を維持。
  const isDev = process.env.NODE_ENV === "development"
  // Next.js の dev モード (Turbopack/Webpack HMR) は eval を使うため unsafe-eval が必須。
  // dev では HMR の WebSocket も許可する。
  const scriptSrc = isDev
    ? `'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval' 'unsafe-inline'`
    : `'self' 'nonce-${nonce}' 'strict-dynamic'`
  const connectSrc = isDev ? `'self' https: ws: wss:` : `'self' https:`

  const csp = `
    default-src 'self';
    script-src ${scriptSrc};
    style-src 'self' 'unsafe-inline';
    img-src 'self' data: blob: https:;
    font-src 'self' data: https:;
    connect-src ${connectSrc};
    media-src 'self' https:;
    object-src 'none';
    base-uri 'self';
    frame-ancestors 'none';
    form-action 'self' https://accounts.google.com https://access.line.me;
  `
    .replace(/\s{2,}/g, " ")
    .trim()

  return csp
}

const withSession = auth((req, _event: NextFetchEvent) => {
  const { pathname } = req.nextUrl
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64")
  const csp = buildCsp(nonce)
  const isProtected = PROTECTED_PREFIXES.some(p => pathname.startsWith(p))
  const isNoStore =
    pathname === "/" || NO_STORE_PREFIXES.some(p => pathname === p || pathname.startsWith(`${p}/`))
  const isAuthenticated = !!req.auth?.user?.id

  const personal =
    (pathname === "/" || pathname === "/group") &&
    (isAuthenticated || req.cookies.has("wm_guest_token"))
  const privateRoute =
    personal ||
    pathname === "/privacy" ||
    pathname.startsWith("/group/") ||
    pathname.startsWith("/solo/") ||
    ["/record", "/oauth", "/auth", "/settings", "/liff", "/line"].some(
      p => pathname === p || pathname.startsWith(p + "/"),
    )

  function applyHeaders(response: NextResponse) {
    response.headers.set("Content-Security-Policy", csp)
    response.headers.set("x-nonce", nonce)
    response.headers.set("X-Content-Type-Options", "nosniff")
    if (isNoStore || privateRoute)
      response.headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate")
    if (privateRoute) {
      response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive")
      response.headers.set("Referrer-Policy", "no-referrer")
    }
    return response
  }

  if (isProtected && !isAuthenticated) {
    const base = process.env.AUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://warimeshi.com"
    const url = new URL(base)
    url.pathname = "/auth/login"
    url.searchParams.set("redirect", pathname)

    return applyHeaders(NextResponse.redirect(url.toString()))
  }

  const requestHeaders = new Headers(req.headers)
  requestHeaders.set("x-nonce", nonce)
  requestHeaders.set("Content-Security-Policy", csp)

  return applyHeaders(NextResponse.next({ request: { headers: requestHeaders } }))
})

export const proxy: NextProxy = async (request, event) => {
  const response = await withSession(request, event)
  // Auth.js adds rolling session cookies after our callback returns. A late
  // prefetch in another tab must not write them back after a successful logout.
  // Only a document navigation renews the session. Route handlers still set
  // their own cookies, including the explicit expirations from POST /auth/logout.
  const navigate =
    request.method === "GET" &&
    request.headers.get("sec-fetch-dest") === "document" &&
    request.headers.get("sec-fetch-mode") === "navigate" &&
    !request.headers.get("sec-purpose")?.includes("prefetch") &&
    !request.headers.get("purpose")?.includes("prefetch") &&
    request.nextUrl.pathname !== "/auth/logout"
  if (!navigate && response) response.headers.delete("set-cookie")
  return response
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}
