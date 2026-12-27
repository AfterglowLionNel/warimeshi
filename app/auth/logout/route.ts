import { signOut } from "@/lib/auth"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { NextResponse, type NextRequest } from "next/server"
import { revalidatePath } from "next/cache"

const AUTH_COOKIE_NAMES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "authjs.csrf-token",
  "__Host-authjs.csrf-token",
  "authjs.callback-url",
  "__Secure-authjs.callback-url",
  "authjs.pkce.code_verifier",
  "__Secure-authjs.pkce.code_verifier",
  "authjs.state",
  "__Secure-authjs.state",
  "authjs.nonce",
  "__Secure-authjs.nonce",
]

function clearAuthCookies(response: NextResponse, request: NextRequest) {
  const secure =
    request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https"
  // Expire only the Auth.js cookies and chunks actually sent, keeping headers small.
  for (const { name } of request.cookies.getAll()) {
    if (!AUTH_COOKIE_NAMES.includes(name.replace(/\.\d+$/, ""))) continue
    response.cookies.set(name, "", {
      expires: new Date(0),
      httpOnly: true,
      maxAge: 0,
      path: "/",
      sameSite: "lax",
      secure: secure || name.startsWith("__"),
    })
  }
}

function addLogoutHeaders(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store, no-cache, max-age=0, must-revalidate")
  response.headers.set("Clear-Site-Data", '"cache"')
  return response
}

async function clearServerSession() {
  await signOut({ redirect: false })

  revalidatePath("/")
  revalidatePath("/group")
  revalidatePath("/settings")
}

// Opening an old bookmark or a prefetched link must never end a session.
export function GET(request: NextRequest) {
  const origin = process.env.AUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin
  return NextResponse.redirect(new URL("/settings", origin))
}

export async function POST(request: NextRequest) {
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail
  await clearServerSession()

  const response = NextResponse.json({ ok: true })
  clearAuthCookies(response, request)
  return addLogoutHeaders(response)
}
