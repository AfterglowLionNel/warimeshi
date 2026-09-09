import "server-only"
import { cookies } from "next/headers"
import { auth } from "@/lib/auth"
import { resolveDbUserId, resolveUserIdFromGuestToken } from "./permissions"

/** The same verified identity is used by server pages and guest-capable APIs. */
export async function requestUserId(request?: Request): Promise<string | null> {
  const session = await auth()
  if (session?.user?.id) {
    const id = await resolveDbUserId(session.user.id, session.user.email)
    if (id) return id
  }
  const token = request?.headers.get("X-Guest-Token") || (await cookies()).get("wm_guest_token")?.value
  return token ? resolveUserIdFromGuestToken(token) : null
}
