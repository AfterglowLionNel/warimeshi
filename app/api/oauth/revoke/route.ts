import { revokeToken } from "@/lib/oauth/server"
import { disabled, json, preflight, readForm } from "@/lib/oauth/http"

// RFC 7009。トークンが無効でも 200 を返す。失効は連携ごと行う。
export async function POST(request: Request) {
  const off = disabled()
  if (off) return off
  const form = await readForm(request)
  const token = form?.get("token")
  if (token) await revokeToken(token)
  return json({})
}

export const OPTIONS = preflight
