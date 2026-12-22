import { z } from "zod"
import { requestUserId } from "@/lib/auth/request-user"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { readJson } from "@/lib/security/read-json"
import { transferOwnership } from "@/lib/services/tables"

const schema = z.object({ newOwnerMemberId: z.string().uuid() }).strict()

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const failure = requireSameOrigin(request)
  if (failure) return failure
  const userId = await requestUserId(request)
  if (!userId) return Response.json({ error: "再度ログインしてください。" }, { status: 401 })
  const { id } = await params
  const body = schema.safeParse(await readJson(request))
  if (!z.string().uuid().safeParse(id).success || !body.success) {
    return Response.json({ error: "交代する人を選んでください。" }, { status: 400 })
  }
  return transferOwnership(userId, id, body.data.newOwnerMemberId)
}
