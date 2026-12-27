import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { createHmac, randomBytes, randomUUID } from "node:crypto"
import type { PGlite } from "@electric-sql/pglite"
import { and, eq } from "drizzle-orm"
import sharp from "sharp"
import { Client } from "@modelcontextprotocol/client"
import { InMemoryTransport } from "@modelcontextprotocol/server"
import * as schema from "@/lib/db/schema"
import { DEFAULT_BILLING } from "@/lib/utils/billing"
import { createTestDatabase, type TestDatabase } from "./helpers/pglite"

// LINE 公式アカウント（docs/line.md）。LINE の API は差し替え、返信の中身と DB の変化を確かめる。

const state = vi.hoisted(() => ({
  db: null as unknown,
  replies: [] as { token: string; messages: Record<string, unknown>[] }[],
  pushes: [] as { to: string; messages: Record<string, unknown>[] }[],
  pending: [] as Promise<unknown>[],
  image: null as Buffer | null,
}))
vi.mock("@/lib/db", () => ({
  get db() {
    return state.db
  },
}))
vi.mock("@/lib/security/rate-limit", () => ({
  clientKey: () => "test",
  rateLimit: async () => ({ allowed: true, remaining: 1, retryAfterSec: 0 }),
  rateLimitHeaders: () => ({}),
}))
vi.mock("@/lib/line/client", () => ({
  replyMessages: async (token: string, messages: Record<string, unknown>[]) => {
    state.replies.push({ token, messages })
  },
  pushMessages: async (to: string, messages: Record<string, unknown>[]) => {
    state.pushes.push({ to, messages })
  },
  getProfile: async () => ({ displayName: "LINEの人" }),
  getMessageContent: async () => ({ data: state.image!, contentType: "image/png" }),
  showLoading: async () => {},
}))
vi.mock("next/server", async original => ({
  ...(await original<typeof import("next/server")>()),
  after: (fn: () => Promise<unknown>) => {
    state.pending.push(fn())
  },
}))

import { verifyLineSignature } from "@/lib/line/signature"
import { decodeAction, encodeAction } from "@/lib/line/actions"
import {
  checkConfirmCode,
  checkLinkToken,
  createLineUser,
  findUserByLine,
  issueConfirmText,
  issueLinkToken,
  parseConfirmCode,
  linkLineToUser,
  mergeLineAccountInto,
} from "@/lib/line/identity"
import { handleLineEvent, _test, type LineEvent } from "@/lib/line/handlers"
import { getLineImage, saveLineImage } from "@/lib/line/images"
import { POST as webhook } from "@/app/api/line/webhook/route"
import { createWarimeshiServer } from "@/lib/mcp/server"

let pg: PGlite
let database: TestDatabase
const lineId = () => "U" + randomBytes(16).toString("hex")
const SECRET = "channel-secret-for-test"

beforeAll(async () => {
  ;({ pg, database } = await createTestDatabase())
  state.db = database
}, 30000)
afterAll(async () => {
  await pg?.close()
})
beforeEach(() => {
  state.replies = []
  state.pending = []
  vi.stubEnv("LINE_ENABLED", "1")
  vi.stubEnv("LINE_CHANNEL_ID", "1234567890")
  vi.stubEnv("LINE_CHANNEL_SECRET", SECRET)
  vi.stubEnv("LINE_ALLOWED_USER_IDS", "")
  vi.stubEnv("AUTH_SECRET", "test-auth-secret-test-auth-secret")
  vi.stubEnv("LINE_IMAGES_ENABLED", "1")
})
afterEach(() => {
  vi.unstubAllEnvs()
})

let seq = 0
function userEvent(lineUserId: string, rest: Partial<LineEvent>): LineEvent {
  return {
    type: "message",
    webhookEventId: `ev-${++seq}-${randomUUID()}`,
    replyToken: `rt-${seq}`,
    source: { type: "user", userId: lineUserId },
    ...rest,
  }
}
function groupEvent(
  groupId: string,
  lineUserId: string | undefined,
  rest: Partial<LineEvent>,
): LineEvent {
  return {
    type: "message",
    webhookEventId: `ev-${++seq}-${randomUUID()}`,
    replyToken: `rt-${seq}`,
    source: { type: "group", groupId, userId: lineUserId },
    ...rest,
  }
}
const postback = (action: Parameters<typeof encodeAction>[0]) => ({
  type: "postback",
  postback: { data: encodeAction(action) },
})
const lastReply = () => JSON.stringify(state.replies.at(-1)?.messages ?? [])

async function seedTable(ownerId: string, opts: { password?: string } = {}) {
  const tableId = randomUUID()
  await database.insert(schema.tables).values({
    id: tableId,
    ownerUserId: ownerId,
    name: "金曜の飲み会",
    eventDate: new Date("2026-12-11"),
    inviteToken: randomUUID(),
    billingSettings: DEFAULT_BILLING,
    invitePassword: opts.password ?? null,
  })
  const memberId = randomUUID()
  await database
    .insert(schema.tableMembers)
    .values({ id: memberId, tableId, userId: ownerId, displayName: "幹事", isMaster: true })
  await database.insert(schema.orders).values({
    tableId,
    memberId,
    createdByUserId: ownerId,
    itemName: "生ビール",
    unitPrice: 550,
    quantity: 3,
    lineTotal: 1650,
  })
  return { tableId, memberId }
}

describe("signature and actions", () => {
  it("accepts only the body signed with the channel secret", () => {
    const body = JSON.stringify({ events: [] })
    const sig = createHmac("sha256", SECRET).update(body).digest("base64")
    expect(verifyLineSignature(body, sig, SECRET)).toBe(true)
    expect(verifyLineSignature(body + " ", sig, SECRET)).toBe(false)
    expect(verifyLineSignature(body, null, SECRET)).toBe(false)
    expect(verifyLineSignature(body, sig, "other")).toBe(false)
  })
  it("round-trips postback data and rejects unknown or malformed data", () => {
    const t = randomUUID(),
      p = randomUUID()
    expect(decodeAction(encodeAction({ a: "paid", t, p, v: "1" }))).toEqual({
      a: "paid",
      t,
      p,
      v: "1",
    })
    expect(decodeAction("a=paid&t=x")).toBeNull()
    expect(decodeAction("a=drop_tables")).toBeNull()
    expect(decodeAction("a=home&" + "x".repeat(400))).toBeNull()
  })
  it("recognises the group call words and mentions only", () => {
    expect(
      _test.isCall({
        type: "message",
        webhookEventId: "x",
        source: { type: "group", groupId: "C1" },
        message: { id: "1", type: "text", text: " わりめし " },
      }),
    ).toBe(true)
    expect(
      _test.isCall({
        type: "message",
        webhookEventId: "x",
        source: { type: "group", groupId: "C1" },
        message: { id: "1", type: "text", text: "わりめし行こう" },
      }),
    ).toBe(false)
    expect(
      _test.isCall({
        type: "message",
        webhookEventId: "x",
        source: { type: "group", groupId: "C1" },
        message: {
          id: "1",
          type: "text",
          text: "@warimeshi",
          mention: { mentionees: [{ isSelf: true }] },
        },
      }),
    ).toBe(true)
  })
})

describe("identity", () => {
  it("creates one account per LINE user and links it like a LINE login", async () => {
    const lid = lineId()
    const a = await createLineUser(lid, "花子")
    const b = await createLineUser(lid, "別名")
    expect(b.id).toBe(a.id)
    expect((await findUserByLine(lid))?.id).toBe(a.id)
    const rows = await database
      .select()
      .from(schema.accounts)
      .where(and(eq(schema.accounts.provider, "line"), eq(schema.accounts.providerAccountId, lid)))
    expect(rows).toHaveLength(1)
  })
  it("issues a 10 minute link token bound to the LINE user", () => {
    const lid = lineId(),
      now = Date.now()
    const token = issueLinkToken(lid, now)
    expect(checkLinkToken(token, now)).toBe(lid)
    expect(checkLinkToken(token, now + 11 * 60_000)).toBeNull()
    expect(checkLinkToken(token.replace(lid, lineId()), now)).toBeNull()
  })
  it("accepts the confirmation text only from the LINE user it was made for", async () => {
    const web = randomUUID(),
      now = Date.now()
    await database.insert(schema.users).values({ id: web, nickname: "Googleの被害者" })
    const attacker = lineId(),
      victim = lineId()
    // 攻撃者のリンクを被害者が開くと、攻撃者あての文ができる。被害者の LINE から送っても成り立たない。
    const text = issueConfirmText(web, attacker, now)
    const code = parseConfirmCode(text)!
    expect(checkConfirmCode(code, attacker, now)).toBe(web)
    expect(checkConfirmCode(code, victim, now)).toBeNull()
    expect(checkConfirmCode(code, attacker, now + 11 * 60_000)).toBeNull()

    await handleLineEvent(userEvent(victim, { message: { id: "c1", type: "text", text } }))
    expect(lastReply()).toContain("この文は使えません")
    await handleLineEvent(userEvent(victim, postback({ a: "confirm", c: code })))
    expect(await findUserByLine(victim)).toBeNull()

    await handleLineEvent(userEvent(attacker, { message: { id: "c2", type: "text", text } }))
    expect(lastReply()).toContain("Googleの被害者")
    expect(await findUserByLine(attacker)).toBeNull()
    await handleLineEvent(userEvent(attacker, postback({ a: "confirm", c: code })))
    expect((await findUserByLine(attacker))?.id).toBe(web)
  })

  it("links a web account once and refuses conflicts", async () => {
    const web = randomUUID(),
      other = randomUUID(),
      guest = randomUUID()
    await database.insert(schema.users).values([
      { id: web, nickname: "Web" },
      { id: other, nickname: "別" },
      { id: guest, nickname: "ゲスト", isGuestUser: true },
    ])
    const lid = lineId()
    expect(await linkLineToUser(web, lid)).toEqual({ ok: true, already: false })
    expect(await linkLineToUser(web, lid)).toEqual({ ok: true, already: true })
    expect(await linkLineToUser(other, lid)).toEqual({ ok: false, reason: "other_account" })
    expect(await linkLineToUser(web, lineId())).toEqual({ ok: false, reason: "has_other_line" })
    expect(await linkLineToUser(guest, lineId())).toEqual({ ok: false, reason: "guest" })
  })
})

describe("one-to-one chat", () => {
  it("greets an unknown user, then creates the account on 'start'", async () => {
    const lid = lineId()
    await handleLineEvent(userEvent(lid, { type: "follow" }))
    expect(lastReply()).toContain("はじめて使う")
    await handleLineEvent(userEvent(lid, postback({ a: "start" })))
    expect(lastReply()).toContain("アカウントを作りました")
    expect(await findUserByLine(lid)).not.toBeNull()
  })

  it("handles a redelivered event only once", async () => {
    const lid = lineId()
    const event = userEvent(lid, { type: "follow" })
    await handleLineEvent(event)
    await handleLineEvent(event)
    expect(state.replies).toHaveLength(1)
  })

  it("answers only allowed users while LINE_ALLOWED_USER_IDS is set", async () => {
    const allowed = lineId(),
      other = lineId()
    vi.stubEnv("LINE_ALLOWED_USER_IDS", allowed)
    await handleLineEvent(userEvent(other, { type: "follow" }))
    expect(lastReply()).toContain("準備中")
    await handleLineEvent(userEvent(allowed, { type: "follow" }))
    expect(lastReply()).toContain("はじめて使う")
  })

  it("shows the orders and settlement of the chosen bill, and refuses bills the user is not in", async () => {
    const lid = lineId()
    const me = await createLineUser(lid, "幹事")
    const { tableId } = await seedTable(me.id)
    const outsider = await createLineUser(lineId(), "他人")
    const foreign = await seedTable(outsider.id)

    await handleLineEvent(
      userEvent(lid, { message: { id: "m1", type: "text", text: "こんにちは" } }),
    )
    // 選んでいなければ、いちばん新しいテーブルを自動で選ぶ。
    expect(lastReply()).toContain("生ビール ×3")
    await handleLineEvent(userEvent(lid, postback({ a: "switch" })))
    expect(lastReply()).toContain("金曜の飲み会")
    await handleLineEvent(userEvent(lid, postback({ a: "select", t: foreign.tableId })))
    expect(lastReply()).toContain("そのテーブルは開けません")
    await handleLineEvent(userEvent(lid, postback({ a: "select", t: tableId })))
    expect(lastReply()).toContain("生ビール ×3")
    expect(lastReply()).toContain("1,650円")
    await handleLineEvent(userEvent(lid, postback({ a: "settle" })))
    expect(lastReply()).toContain("まだ精算していません")
    await handleLineEvent(userEvent(lid, postback({ a: "invite" })))
    expect(lastReply()).toContain("/group/join/")
    await handleLineEvent(userEvent(lid, postback({ a: "switch" })))
    expect(lastReply()).toContain("新規作成")
    expect(lastReply()).toContain("選択中: 金曜の飲み会")
    await handleLineEvent(userEvent(lid, postback({ a: "delete", t: foreign.tableId })))
    expect(lastReply()).toContain("幹事だけ")
    await handleLineEvent(userEvent(lid, postback({ a: "delete", t: tableId })))
    expect(lastReply()).toContain("元に戻せません")
    await handleLineEvent(userEvent(lid, postback({ a: "deleteok", t: tableId })))
    expect(lastReply()).toContain("を削除しました")
    expect(
      await database.select().from(schema.tables).where(eq(schema.tables.id, tableId)),
    ).toHaveLength(0)
    expect(
      await database.select().from(schema.tables).where(eq(schema.tables.id, foreign.tableId)),
    ).toHaveLength(1)
    const log = await database
      .select()
      .from(schema.mcpAuditLog)
      .where(eq(schema.mcpAuditLog.userId, me.id))
    expect(log.map(l => l.tool)).toContain("line:select")
    expect(log.every(l => l.clientId === "line")).toBe(true)
  })

  it("keeps a sent photo for the sender only, up to 10", async () => {
    state.image = await sharp({
      create: { width: 3000, height: 2000, channels: 3, background: "#ffffff" },
    })
      .png()
      .toBuffer()
    const lid = lineId()
    const me = await createLineUser(lid, "写真の人")
    await handleLineEvent(userEvent(lid, { message: { id: "img1", type: "image" } }))
    expect(lastReply()).toContain("写真を預かりました")
    expect(lastReply()).toContain("預かり中 1/20枚")
    expect(lastReply()).toContain("chatgpt.com/?q=")
    expect(lastReply()).toContain("claude.ai/new?q=")
    expect(lastReply()).toContain("設定のしかた")
    for (const m of JSON.stringify(state.replies.at(-1)).matchAll(/"uri":"([^"]+)"/g))
      expect(m[1].length).toBeLessThanOrEqual(1000)
    const [row] = await database
      .select()
      .from(schema.lineImages)
      .where(eq(schema.lineImages.userId, me.id))
    expect(Math.max(row.width, row.height)).toBe(1568)
    const other = await createLineUser(lineId(), "他人")
    expect(await getLineImage(other.id, row.id)).toBeNull()
    for (let i = 0; i < 19; i++)
      expect((await saveLineImage(me.id, null, state.image)).ok).toBe(true)
    expect(await saveLineImage(me.id, null, state.image)).toEqual({ ok: false, reason: "limit" })
    expect(await saveLineImage(me.id, null, Buffer.from("not an image"))).toEqual({
      ok: false,
      reason: "limit",
    })
    vi.stubEnv("LINE_IMAGES_ENABLED", "")
    await handleLineEvent(userEvent(lid, { message: { id: "img2", type: "image" } }))
    expect(lastReply()).toContain("準備中")
  })

  it("offers the photo picker and answers once for photos sent together", async () => {
    state.image = await sharp({
      create: { width: 50, height: 50, channels: 3, background: "#ffffff" },
    })
      .png()
      .toBuffer()
    const lid = lineId()
    await createLineUser(lid, "まとめて")
    await handleLineEvent(userEvent(lid, postback({ a: "photo" })))
    expect(lastReply()).toContain("cameraRoll")
    const before = state.replies.length
    for (let index = 1; index <= 3; index++)
      await handleLineEvent(
        userEvent(lid, {
          message: { id: `set-${index}`, type: "image", imageSet: { id: "set", index, total: 3 } },
        }),
      )
    expect(state.replies.length).toBe(before + 1)
    expect(lastReply()).toContain("写真を3枚預かりました")
    expect(lastReply()).toContain(encodeURIComponent("warimeshiのLINEの写真をすべて読んで登録して"))
  })
})

describe("group chat", () => {
  it("ignores small talk, lets only the organizer bind a bill, and lets members join without the invite password", async () => {
    const groupId = "C" + randomBytes(16).toString("hex")
    const ownerLid = lineId(),
      friendLid = lineId()
    const owner = await createLineUser(ownerLid, "幹事")
    const { tableId } = await seedTable(owner.id, { password: "encrypted-or-plain" })

    await handleLineEvent(
      groupEvent(groupId, ownerLid, {
        message: { id: "t1", type: "text", text: "今日どこ行く？" },
      }),
    )
    expect(state.replies).toHaveLength(0)
    await handleLineEvent(
      groupEvent(groupId, ownerLid, { message: { id: "t2", type: "text", text: "わりめし" } }),
    )
    expect(lastReply()).toContain("このグループで使うテーブル")

    await handleLineEvent(groupEvent(groupId, friendLid, postback({ a: "gbind", t: tableId })))
    expect(lastReply()).toContain("友だちに追加")
    await createLineUser(friendLid, "友だち")
    await handleLineEvent(groupEvent(groupId, friendLid, postback({ a: "gbind", t: tableId })))
    expect(lastReply()).toContain("幹事だけ")
    expect(
      await database.select().from(schema.lineGroups).where(eq(schema.lineGroups.groupId, groupId)),
    ).toHaveLength(0)
    await handleLineEvent(groupEvent(groupId, ownerLid, postback({ a: "gbind", t: tableId })))
    expect(lastReply()).toContain("生ビール")
    expect(lastReply()).toContain("参加する")

    await handleLineEvent(groupEvent(groupId, friendLid, postback({ a: "gjoin" })))
    expect(lastReply()).toContain("参加しました")
    const friend = await findUserByLine(friendLid)
    const members = await database
      .select()
      .from(schema.tableMembers)
      .where(eq(schema.tableMembers.tableId, tableId))
    expect(members.some(m => m.userId === friend!.id && m.displayName === "LINEの人")).toBe(true)
    await handleLineEvent(groupEvent(groupId, friendLid, postback({ a: "gjoin" })))
    expect(lastReply()).toContain("すでに")
  })

  it("keeps only the photo sent by the person who pressed the receipt button", async () => {
    state.image = await sharp({
      create: { width: 200, height: 100, channels: 3, background: "#000" },
    })
      .png()
      .toBuffer()
    const groupId = "C" + randomBytes(16).toString("hex")
    const ownerLid = lineId(),
      friendLid = lineId()
    const owner = await createLineUser(ownerLid, "幹事")
    const { tableId } = await seedTable(owner.id)
    await handleLineEvent(groupEvent(groupId, ownerLid, postback({ a: "gbind", t: tableId })))
    await createLineUser(friendLid, "友だち")

    const before = state.replies.length
    await handleLineEvent(groupEvent(groupId, friendLid, { message: { id: "p1", type: "image" } }))
    expect(state.replies.length).toBe(before)
    await handleLineEvent(groupEvent(groupId, ownerLid, postback({ a: "gupload" })))
    expect(lastReply()).toContain("5分以内")
    await handleLineEvent(groupEvent(groupId, ownerLid, { message: { id: "p2", type: "image" } }))
    expect(lastReply()).toContain("写真を預かりました")
    const count = state.replies.length
    await handleLineEvent(groupEvent(groupId, ownerLid, { message: { id: "p3", type: "image" } }))
    expect(state.replies.length).toBe(count)
    const images = await database
      .select()
      .from(schema.lineImages)
      .where(eq(schema.lineImages.userId, owner.id))
    expect(images).toHaveLength(1)
    expect(images[0].tableId).toBe(tableId)
  })
})

describe("merging the LINE account into the web account", () => {
  it("moves bills, orders and the LINE login to the web account and removes the LINE-only account", async () => {
    const lid = lineId()
    const lineUser = await createLineUser(lid, "LINEの私")
    const web = randomUUID()
    await database.insert(schema.users).values({ id: web, nickname: "Googleの私" })
    await database
      .insert(schema.accounts)
      .values({ userId: web, type: "oauth", provider: "google", providerAccountId: randomUUID() })
    const own = await seedTable(lineUser.id)
    const shared = await seedTable(web)
    const lineMember = randomUUID()
    await database.insert(schema.tableMembers).values({
      id: lineMember,
      tableId: shared.tableId,
      userId: lineUser.id,
      displayName: "LINEの私",
    })
    await database.insert(schema.orders).values({
      tableId: shared.tableId,
      memberId: lineMember,
      createdByUserId: lineUser.id,
      itemName: "ハイボール",
      unitPrice: 500,
      quantity: 1,
      lineTotal: 500,
    })

    expect(await linkLineToUser(web, lid)).toEqual({ ok: false, reason: "other_account" })
    const result = await mergeLineAccountInto(web, lid)
    expect(result).toMatchObject({ ok: true, recalculationRequired: [shared.tableId] })
    expect((await findUserByLine(lid))?.id).toBe(web)
    expect(
      await database.select().from(schema.users).where(eq(schema.users.id, lineUser.id)),
    ).toHaveLength(0)
    const [table] = await database
      .select()
      .from(schema.tables)
      .where(eq(schema.tables.id, own.tableId))
    expect(table.ownerUserId).toBe(web)
    const sharedMembers = await database
      .select()
      .from(schema.tableMembers)
      .where(eq(schema.tableMembers.tableId, shared.tableId))
    expect(sharedMembers.filter(m => m.userId === web)).toHaveLength(1)
    const sharedOrders = await database
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.tableId, shared.tableId))
    expect(sharedOrders.reduce((sum, o) => sum + o.lineTotal, 0)).toBe(1650 + 500)
    expect(new Set(sharedOrders.map(o => o.memberId)).size).toBe(1)
  })

  it("changes nothing when both accounts are in a bill with a paid payment", async () => {
    const lid = lineId()
    const lineUser = await createLineUser(lid, "LINEの私")
    const web = randomUUID()
    await database.insert(schema.users).values({ id: web, nickname: "Googleの私" })
    const shared = await seedTable(web)
    const lineMember = randomUUID()
    await database.insert(schema.tableMembers).values({
      id: lineMember,
      tableId: shared.tableId,
      userId: lineUser.id,
      displayName: "LINEの私",
    })
    await database.insert(schema.payments).values({
      tableId: shared.tableId,
      fromMemberId: lineMember,
      toMemberId: shared.memberId,
      amount: 1000,
      isPaid: true,
      splitMode: "equal",
    })
    expect(await mergeLineAccountInto(web, lid)).toEqual({ ok: false, reason: "settled_conflict" })
    expect((await findUserByLine(lid))?.id).toBe(lineUser.id)
    expect(
      await database
        .select()
        .from(schema.tableMembers)
        .where(eq(schema.tableMembers.id, lineMember)),
    ).toHaveLength(1)
  })

  it("introduces the service when a linked user adds the account as a friend", async () => {
    const lid = lineId()
    await createLineUser(lid, "既存")
    await handleLineEvent(userEvent(lid, { type: "follow" }))
    expect(lastReply()).toContain("友だち追加ありがとうございます")
    expect(lastReply()).toContain("テーブルを選んでください")
    await handleLineEvent(userEvent(lid, postback({ a: "link" })))
    expect(lastReply()).toContain("/line/link?t=")
  })
})

describe("webhook route", () => {
  const request = (body: string, signature: string | null) =>
    new Request("http://localhost/api/line/webhook", {
      method: "POST",
      body,
      headers: signature ? { "x-line-signature": signature } : {},
    })
  it("is hidden when LINE is off and rejects a wrong signature", async () => {
    vi.stubEnv("LINE_ENABLED", "")
    expect((await webhook(request("{}", "x"))).status).toBe(404)
    vi.stubEnv("LINE_ENABLED", "1")
    expect((await webhook(request("{}", "bad"))).status).toBe(401)
  })
  it("returns 200 at once and handles the events afterwards", async () => {
    const lid = lineId()
    const body = JSON.stringify({ destination: "x", events: [userEvent(lid, { type: "follow" })] })
    const res = await webhook(
      request(body, createHmac("sha256", SECRET).update(body).digest("base64")),
    )
    expect(res.status).toBe(200)
    await Promise.all(state.pending)
    expect(lastReply()).toContain("はじめて使う")
  })
})

describe("MCP tools for LINE photos", () => {
  async function connect(userId: string) {
    const server = createWarimeshiServer({
      userId,
      grantId: randomUUID(),
      clientId: "test",
      scopes: ["bills.read", "bills.write"],
    })
    const [c, s] = InMemoryTransport.createLinkedPair()
    await server.connect(s)
    const client = new Client({ name: "t", version: "1" })
    await client.connect(c)
    return client
  }
  it("hands each user only their own photos and deletes them when finished", async () => {
    state.pushes = []
    const myLine = lineId()
    const me = await createLineUser(myLine, "本人"),
      other = await createLineUser(lineId(), "他人")
    const { tableId } = await seedTable(me.id)
    const saved = await saveLineImage(
      me.id,
      tableId,
      await sharp({ create: { width: 10, height: 10, channels: 3, background: "#fff" } })
        .png()
        .toBuffer(),
    )
    if (!saved.ok) throw new Error("save failed")
    const mine = await connect(me.id)
    const list = await mine.callTool({ name: "list_line_images", arguments: {} })
    expect(JSON.stringify(list.structuredContent)).toContain(saved.id)
    const got = await mine.callTool({ name: "get_line_image", arguments: { imageId: saved.id } })
    expect((got.content as { type: string }[]).some(c => c.type === "image")).toBe(true)
    const theirs = await connect(other.id)
    expect(
      (await theirs.callTool({ name: "get_line_image", arguments: { imageId: saved.id } })).isError,
    ).toBe(true)
    expect(
      (await theirs.callTool({ name: "finish_line_image", arguments: { imageId: saved.id } }))
        .structuredContent,
    ).toMatchObject({ deleted: false })
    expect(
      (await mine.callTool({ name: "finish_line_image", arguments: { imageId: saved.id } }))
        .structuredContent,
    ).toMatchObject({ deleted: true, notifiedOnLine: true })
    expect(state.pushes).toHaveLength(1)
    expect(state.pushes[0].to).toBe(myLine)
    expect(JSON.stringify(state.pushes[0].messages)).toContain("写真から登録しました")
    vi.stubEnv("LINE_IMAGES_ENABLED", "")
    expect((await (await connect(me.id)).listTools()).tools.map(t => t.name)).not.toContain(
      "get_line_image",
    )
  })
})
