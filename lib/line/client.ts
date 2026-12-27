import "server-only"
import { lineApiBase, lineChannel, lineDataApiBase } from "./config"

// LINE の Messaging API。アクセストークンはチャネル ID とシークレットから、15分有効のものをその都度発行して使い回す。

let cached: { token: string; expiresAt: number } | null = null

async function accessToken() {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token
  const channel = lineChannel()
  if (!channel) throw new Error("LINE channel is not configured")
  const res = await fetch(`${lineApiBase()}/oauth2/v3/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: channel.id,
      client_secret: channel.secret,
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`LINE token request failed: ${res.status}`)
  const data = (await res.json()) as { access_token: string; expires_in: number }
  cached = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 }
  return cached.token
}

async function call(path: string, init: RequestInit = {}, base = lineApiBase()) {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok)
    throw new Error(`LINE API ${path.split("/").slice(0, 4).join("/")} failed: ${res.status}`)
  return res
}

export type LineMessage = Record<string, unknown>

/** 返信。通数に数えない。返信のトークンは1回だけ、受け取ってから1分以内に使う。 */
export async function replyMessages(replyToken: string, messages: LineMessage[]) {
  await call("/v2/bot/message/reply", {
    method: "POST",
    body: JSON.stringify({ replyToken, messages: messages.slice(0, 5) }),
  })
}

/** こちらから送る（通数に数える。無料プランは月200通）。写真の登録が済んだ知らせだけに使う。 */
export async function pushMessages(to: string, messages: LineMessage[]) {
  await call("/v2/bot/message/push", {
    method: "POST",
    body: JSON.stringify({ to, messages: messages.slice(0, 5) }),
  })
}

/** 送られた画像を受け取る。LINE 側の保存期間は保証されないので、届いたらすぐに取る。 */
export async function getMessageContent(messageId: string) {
  const res = await call(
    `/v2/bot/message/${encodeURIComponent(messageId)}/content`,
    {},
    lineDataApiBase(),
  )
  return {
    data: Buffer.from(await res.arrayBuffer()),
    contentType: res.headers.get("content-type") || "application/octet-stream",
  }
}

export async function getProfile(lineUserId: string, groupId?: string) {
  const path = groupId
    ? `/v2/bot/group/${encodeURIComponent(groupId)}/member/${encodeURIComponent(lineUserId)}`
    : `/v2/bot/profile/${encodeURIComponent(lineUserId)}`
  try {
    const data = (await (await call(path)).json()) as { displayName?: string }
    return { displayName: data.displayName?.trim().slice(0, 50) || null }
  } catch {
    return { displayName: null }
  }
}

/** 返事を作るあいだ、トークに読み込み中の表示を出す（1対1だけ）。失敗しても処理は続ける。 */
export async function showLoading(lineUserId: string) {
  try {
    await call("/v2/bot/chat/loading/start", {
      method: "POST",
      body: JSON.stringify({ chatId: lineUserId, loadingSeconds: 10 }),
    })
  } catch {
    /* 表示だけなので無視する */
  }
}
