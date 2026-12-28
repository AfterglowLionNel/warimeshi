import { readJson } from "@/lib/security/read-json"
import { NextResponse } from "next/server"
import { z } from "zod"
import { requestUserId } from "@/lib/auth/request-user"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { mutateOrder, orderUpdatesSchema } from "@/lib/services/orders"

type Context = { params: Promise<{ id: string }> }

async function mutate(request: Request, context: Context, remove: boolean) {
  const originFail = requireSameOrigin(request)
  if (originFail) return originFail
  const userId = await requestUserId(request)
  if (!userId) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 })
  const { id } = await context.params
  if (!z.string().uuid().safeParse(id).success)
    return NextResponse.json({ error: "注文が見つかりません" }, { status: 400 })
  const body = remove ? {} : await readJson(request)
  const parsed = orderUpdatesSchema.safeParse(
    body && typeof body === "object" && "updates" in body ? body.updates : body,
  )
  if (!parsed.success)
    return NextResponse.json({ error: "品名・単価・数量を確認してください" }, { status: 400 })
  const expected = request.headers.get("X-Order-Updated-At")
  if (
    remove &&
    expected !== null &&
    !z.string().datetime({ offset: true }).safeParse(expected).success
  ) {
    return NextResponse.json(
      { error: "注文を確認できませんでした。注文を開き直してください。" },
      { status: 400 },
    )
  }
  return mutateOrder(userId, id, remove ? null : parsed.data, {
    expectedUpdatedAt: remove && expected ? expected : undefined,
  })
}

export const PATCH = (request: Request, context: Context) => mutate(request, context, false)
export const DELETE = (request: Request, context: Context) => mutate(request, context, true)
