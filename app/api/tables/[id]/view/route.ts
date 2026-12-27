import { z } from "zod"
import { requestUserId } from "@/lib/auth/request-user"
import { readTableView } from "@/lib/services/table-view"

const headers = { "Cache-Control": "private, no-store" }
const failure = (status: number) =>
  Response.json({ error: "テーブルを読み込めません。" }, { status, headers })

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return failure(400)
  try {
    const userId = await requestUserId(request)
    if (!userId) return failure(401)
    const result = await readTableView(userId, { id })
    if (result.status !== "ok") return failure(result.status === "missing" ? 404 : 403)
    return Response.json(result.view, { headers })
  } catch (error) {
    console.error("table-view", { type: error instanceof Error ? error.name : "UnknownError" })
    return failure(503)
  }
}
