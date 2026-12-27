import "server-only"

// LINE 公式アカウントの設定。環境変数で渡す。LINE_ENABLED=1 のときだけ関係するルートを開く。

export function lineEnabled() {
  return process.env.LINE_ENABLED === "1"
}

export function lineChannel() {
  const id = process.env.LINE_CHANNEL_ID || ""
  const secret = process.env.LINE_CHANNEL_SECRET || ""
  return id && secret ? { id, secret } : null
}

export function liffId() {
  return process.env.LINE_LIFF_ID || ""
}

/** LINE の API の送り先。手元の確認では、代わりのサーバーに向ける。 */
export function lineApiBase() {
  return process.env.LINE_API_BASE || "https://api.line.me"
}
export function lineDataApiBase() {
  return process.env.LINE_DATA_API_BASE || process.env.LINE_API_BASE || "https://api-data.line.me"
}

/** 全員に開放するまで、LINE_ALLOWED_USER_IDS（users.id か LINE の利用者 ID）に入れた人だけに応答する。空なら全員。 */
export function lineAllowed(lineUserId: string, userId: string | null) {
  const list = (process.env.LINE_ALLOWED_USER_IDS || "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean)
  if (list.length === 0) return true
  return list.includes(lineUserId) || (!!userId && list.includes(userId))
}

/** LINE の中で開く画面（LIFF）の URL。LIFF のエンドポイントは https://warimeshi.com/liff。to はサイトの中のパスか @order などの行き先。 */
export function liffUrl(to: string) {
  const id = liffId()
  return id ? `https://liff.line.me/${id}?to=${encodeURIComponent(to)}` : null
}

/** 公式アカウントのトークを、文を入力欄に入れた状態で開く URL。 */
export function lineSendUrl(message: string) {
  const chat = lineChatUrl()
  return chat ? `${chat}?${encodeURIComponent(message)}` : null
}

/** 公式アカウントのトークを開く URL（ベーシック ID は LINE_BASIC_ID、例: @724rxwqu）。 */
export function lineChatUrl() {
  const id = process.env.LINE_BASIC_ID || ""
  return /^@[0-9a-z._-]{3,30}$/i.test(id)
    ? `https://line.me/R/oaMessage/${encodeURIComponent(id)}/`
    : null
}
