import { menuHeaders } from "@/lib/menu/client"

export type SendTarget = {
  url: string
  /** サーバーが理由を返さなかったときに出す文。登録されていないと分かったとき。 */
  refused: string
  /** 同じく、登録されたか分からないとき。 */
  unknown: string
}

export type SendResult<T> =
  { saved: true; data: T } | { saved: false; refused: boolean; status?: number; error: string }

/** 送る内容。送り直すときに同じものを使えるよう、番号を付けて文字列にしておく。 */
export const requestBody = (content: object) =>
  JSON.stringify({ requestId: crypto.randomUUID(), ...content })

/**
 * 失敗の応答から、前に送った分も含めて、登録されていないと言い切れるか。
 * 送り直しへの 401・403・429 などは、前の分を調べる前に返るので、登録済みのこともある。
 */
const isRefusal = (status: number, resending: boolean) =>
  resending ? status === 400 || status === 409 : status >= 400 && status < 500

/**
 * 新しい登録を送る。サーバーは、同じ番号の内容を1回だけ登録する。
 * refused が false なら、登録されたかどうかが分からないので、同じ body だけを送り直す。
 * 内容や番号を変えて送ると、前の分も残って二重になる。
 */
export async function sendOnce<T = unknown>(
  target: SendTarget,
  body: string,
  resending: boolean,
): Promise<SendResult<T>> {
  try {
    const response = await fetch(target.url, {
      method: "POST",
      headers: menuHeaders(),
      body,
      signal: AbortSignal.timeout(15000),
    })
    if (response.ok) return { saved: true, data: (await response.json()) as T }
    const { error } = (await response.json().catch(() => ({}))) as { error?: string }
    const refused = isRefusal(response.status, resending)
    return {
      saved: false,
      refused,
      status: response.status,
      error: error || (refused ? target.refused : target.unknown),
    }
  } catch {
    return { saved: false, refused: false, error: target.unknown }
  }
}
