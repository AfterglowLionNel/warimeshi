import { NextResponse } from "next/server"
import { z } from "zod"
import { requestUserId } from "@/lib/auth/request-user"
import { readJson } from "@/lib/security/read-json"
import { requireSameOrigin } from "@/lib/security/origin-check"
import { createMenuItems, deleteMenuItem, editMenuItem, listMenu } from "@/lib/services/menu"

type Context = { params: Promise<{ id: string }> }

async function identify(request: Request, { params }: Context) {
  const userId = await requestUserId(request)
  if (!userId) return { fail: NextResponse.json({ error: "ログインが必要です" }, { status: 401 }) }
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success)
    return { fail: NextResponse.json({ error: "テーブルが見つかりません" }, { status: 400 }) }
  return { userId, id }
}

export async function GET(request: Request, context: Context) {
  const who = await identify(request, context)
  if (who.fail) return who.fail
  return listMenu(who.userId, who.id)
}

async function mutate(
  request: Request,
  context: Context,
  action: (userId: string, tableId: string, raw: unknown) => Promise<NextResponse>,
) {
  const fail = requireSameOrigin(request)
  if (fail) return fail
  const who = await identify(request, context)
  if (who.fail) return who.fail
  return action(who.userId, who.id, await readJson(request))
}

export const POST = (request: Request, context: Context) =>
  mutate(request, context, createMenuItems)
export const PATCH = (request: Request, context: Context) => mutate(request, context, editMenuItem)
export const DELETE = (request: Request, context: Context) =>
  mutate(request, context, deleteMenuItem)
