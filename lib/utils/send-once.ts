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

/** 登録されたか分からないまま画面を閉じた内容。sent は送った内容、input は画面に出す入力。 */
export function readUnfinished<Input>(storageKey: string): { sent: string; input: Input } | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(storageKey) || "null")
    return typeof kept?.sent === "string" && kept.input !== undefined ? kept : null
  } catch {
    return null
  }
}

/** 登録されたか分からない間、開き直しても同じ内容を送り直せるよう、タブの中に控える。 */
export function keepUnfinished(storageKey: string, sent: string | undefined, input: unknown) {
  try {
    if (sent) sessionStorage.setItem(storageKey, JSON.stringify({ sent, input }))
    else sessionStorage.removeItem(storageKey)
  } catch {
    /* 保存できない環境では、画面を開いている間だけ控える */
  }
}

/**
 * 送った内容（body）の控えを消す。画面を閉じたあとに応答が届いたときも、登録済みの内容をまた送れないようにする。
 * 控えがもう次の内容に替わっていたら、そのまま残す。
 */
export function forgetSent(storageKey: string, body: string) {
  try {
    const { sent } = JSON.parse(sessionStorage.getItem(storageKey) || "{}")
    if ((sent?.body ?? sent) === body) sessionStorage.removeItem(storageKey)
  } catch {
    /* 保存できない環境には、控えもない */
  }
}
