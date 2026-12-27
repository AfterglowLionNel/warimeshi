import "server-only"
import { createHmac, timingSafeEqual } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { accounts, users } from "@/lib/db/schema"
import { MergeConflictError, announceMerged, mergeUserInto } from "@/lib/services/account-merge"

// LINE の利用者 ID と warimeshi の会員を結び付ける。LINE ログインと同じ accounts（provider = 'line'）の行を使うので、
// LINE で作った会員は、あとから Web に LINE でログインしても同じアカウントになる。

const PROVIDER = "line"
const LINK_TTL_MS = 10 * 60 * 1000
const LINE_USER_ID = /^U[0-9a-f]{32}$/

export type LineMember = { id: string; name: string | null; isGuestUser: boolean }

export function isLineUserId(value: string) {
  return LINE_USER_ID.test(value)
}

export async function findUserByLine(lineUserId: string): Promise<LineMember | null> {
  const [row] = await db
    .select({
      id: users.id,
      name: users.nickname,
      fallback: users.name,
      isGuestUser: users.isGuestUser,
    })
    .from(accounts)
    .innerJoin(users, eq(users.id, accounts.userId))
    .where(and(eq(accounts.provider, PROVIDER), eq(accounts.providerAccountId, lineUserId)))
    .limit(1)
  return row ? { id: row.id, name: row.name ?? row.fallback, isGuestUser: row.isGuestUser } : null
}

/** LINE だけで始める人の会員を作る。同じ LINE の利用者 ID がすでにあれば、その会員を返す。 */
export async function createLineUser(
  lineUserId: string,
  displayName: string | null,
): Promise<LineMember> {
  if (!isLineUserId(lineUserId)) throw new Error("invalid LINE user id")
  return db.transaction(async tx => {
    const [existing] = await tx
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(and(eq(accounts.provider, PROVIDER), eq(accounts.providerAccountId, lineUserId)))
      .for("update")
    if (existing) {
      const [user] = await tx.select().from(users).where(eq(users.id, existing.userId))
      return { id: user.id, name: user.nickname ?? user.name, isGuestUser: user.isGuestUser }
    }
    const name = displayName?.trim().slice(0, 50) || null
    const [user] = await tx
      .insert(users)
      .values({ name, nickname: name })
      .returning({ id: users.id })
    await tx
      .insert(accounts)
      .values({ userId: user.id, type: "oauth", provider: PROVIDER, providerAccountId: lineUserId })
      .onConflictDoNothing()
    const [owner] = await tx
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(and(eq(accounts.provider, PROVIDER), eq(accounts.providerAccountId, lineUserId)))
    if (owner.userId !== user.id) {
      // 同時に別の処理が作っていた。今作った会員は消して、先にできた方を使う。
      await tx.delete(users).where(eq(users.id, user.id))
      const [other] = await tx.select().from(users).where(eq(users.id, owner.userId))
      return { id: other.id, name: other.nickname ?? other.name, isGuestUser: other.isGuestUser }
    }
    return { id: user.id, name, isGuestUser: false }
  })
}

function linkSecret() {
  const value = process.env.LINE_LINK_SECRET || process.env.AUTH_SECRET
  if (!value) throw new Error("AUTH_SECRET is required")
  return value
}
function sign(parts: string[]) {
  return createHmac("sha256", linkSecret())
    .update(["line-link", ...parts].join("|"))
    .digest("base64url")
    .slice(0, 32)
}

/** Web のアカウントとつなぐためのリンクに入れる合い札。10分有効。 */
export function issueLinkToken(lineUserId: string, now = Date.now()) {
  const expires = (now + LINK_TTL_MS).toString(36)
  return `${lineUserId}.${expires}.${sign([lineUserId, expires])}`
}

export function checkLinkToken(token: string, now = Date.now()): string | null {
  const [lineUserId, expires, mac] = token.split(".")
  if (!lineUserId || !expires || !mac || token.length > 120 || !isLineUserId(lineUserId))
    return null
  if (parseInt(expires, 36) < now) return null
  const a = Buffer.from(mac),
    b = Buffer.from(sign([lineUserId, expires]))
  return a.length === b.length && timingSafeEqual(a, b) ? lineUserId : null
}

// サイトでログインした人と、LINE のトークの人が同じだと確かめるための文。サイトの画面が作り、本人がトークから送る。
// 署名に送る人の LINE の利用者 ID を含むので、ほかの人の LINE から送っても成り立たない。
const CONFIRM_PREFIX = "連携コード"

export function issueConfirmText(userId: string, lineUserId: string, now = Date.now()) {
  const expires = (now + LINK_TTL_MS).toString(36)
  return `${CONFIRM_PREFIX} ${userId}.${expires}.${sign(["confirm", userId, lineUserId, expires])}`
}

/** トークに届いた文や、ボタンの中身からコードを取り出す。コードでなければ null。 */
export function parseConfirmCode(message: string) {
  const match = message
    .trim()
    .match(/^連携コード\s+([0-9a-f-]{36}\.[0-9a-z]{1,12}\.[A-Za-z0-9_-]{32})$/)
  return match ? match[1] : null
}

/** コードが、この LINE の利用者あてに作られた期限内のものなら、つなぐ先の会員 ID を返す。 */
export function checkConfirmCode(
  code: string,
  lineUserId: string,
  now = Date.now(),
): string | null {
  const [userId, expires, mac] = code.split(".")
  if (!userId || !expires || !mac || code.length > 120) return null
  if (parseInt(expires, 36) < now) return null
  const a = Buffer.from(mac),
    b = Buffer.from(sign(["confirm", userId, lineUserId, expires]))
  return a.length === b.length && timingSafeEqual(a, b) ? userId : null
}

export type LinkResult =
  | { ok: true; already: boolean }
  | { ok: false; reason: "other_account" | "has_other_line" | "guest" }

/** ログイン中の会員に、LINE の利用者 ID を結び付ける。 */
export async function linkLineToUser(userId: string, lineUserId: string): Promise<LinkResult> {
  return db.transaction(async tx => {
    const [user] = await tx
      .select({ isGuestUser: users.isGuestUser })
      .from(users)
      .where(eq(users.id, userId))
      .for("update")
    if (!user || user.isGuestUser) return { ok: false, reason: "guest" } as const
    const [owner] = await tx
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(and(eq(accounts.provider, PROVIDER), eq(accounts.providerAccountId, lineUserId)))
    if (owner)
      return owner.userId === userId
        ? ({ ok: true, already: true } as const)
        : ({ ok: false, reason: "other_account" } as const)
    const [other] = await tx
      .select({ id: accounts.providerAccountId })
      .from(accounts)
      .where(and(eq(accounts.provider, PROVIDER), eq(accounts.userId, userId)))
    if (other) return { ok: false, reason: "has_other_line" } as const
    await tx
      .insert(accounts)
      .values({ userId, type: "oauth", provider: PROVIDER, providerAccountId: lineUserId })
    return { ok: true, already: false } as const
  })
}

export type MergeResult =
  | { ok: true; tableIds: string[]; recalculationRequired: string[] }
  | { ok: false; reason: "not_linked_elsewhere" | "has_other_line" | "guest" | "settled_conflict" }

/** LINE が別の会員（from）につながっているとき、from をログイン中の会員にまとめる。LINE も一緒に移る。 */
export async function mergeLineAccountInto(
  userId: string,
  lineUserId: string,
): Promise<MergeResult> {
  try {
    const result = await db.transaction(async tx => {
      const [user] = await tx
        .select({ isGuestUser: users.isGuestUser })
        .from(users)
        .where(eq(users.id, userId))
        .for("update")
      if (!user || user.isGuestUser) return { ok: false, reason: "guest" } as const
      const [owner] = await tx
        .select({ userId: accounts.userId })
        .from(accounts)
        .where(and(eq(accounts.provider, PROVIDER), eq(accounts.providerAccountId, lineUserId)))
      if (!owner || owner.userId === userId)
        return { ok: false, reason: "not_linked_elsewhere" } as const
      const [other] = await tx
        .select({ id: accounts.providerAccountId })
        .from(accounts)
        .where(and(eq(accounts.provider, PROVIDER), eq(accounts.userId, userId)))
      if (other) return { ok: false, reason: "has_other_line" } as const
      const merged = await mergeUserInto(tx, owner.userId, userId)
      return { ok: true, ...merged } as const
    })
    if (result.ok) announceMerged(result.tableIds)
    return result
  } catch (error) {
    if (error instanceof MergeConflictError && error.reason === "settled_conflict")
      return { ok: false, reason: "settled_conflict" }
    throw error
  }
}
