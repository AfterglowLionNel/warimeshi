import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import type { PGlite } from "@electric-sql/pglite"
import { eq } from "drizzle-orm"
import * as schema from "@/lib/db/schema"
import { DEFAULT_BILLING } from "@/lib/utils/billing"
import { apiRequest, createTestDatabase, type TestDatabase } from "./helpers/pglite"

// 会計の削除、幹事の交代、別の人を幹事にして作る。

const state = vi.hoisted(() => ({ db: null as unknown, userId: null as string | null }))
vi.mock("@/lib/db", () => ({
  get db() {
    return state.db
  },
}))
vi.mock("@/lib/auth/request-user", () => ({ requestUserId: async () => state.userId }))
vi.mock("@/lib/security/rate-limit", () => ({
  clientKey: () => "test",
  rateLimit: async () => ({ allowed: true }),
  rateLimitHeaders: () => ({}),
}))

import { POST as settle } from "@/app/api/payments/route"
import { POST as addOrders } from "@/app/api/orders/route"
import { DELETE as deleteRoute } from "@/app/api/tables/[id]/route"
import {
  createTable,
  deleteTable,
  getTable,
  listTables,
  setArchived,
  transferOwnership,
  updateTable,
} from "@/lib/services/tables"
import { removeMember } from "@/lib/services/members"

let pg: PGlite
let database: TestDatabase
let owner: string,
  participant: string,
  guest: string,
  outsider: string,
  tableId: string,
  ownerMember: string,
  otherMember: string,
  guestMember: string,
  proxyMember: string
const context = (id = tableId) => ({ params: Promise.resolve({ id }) })
const settleBody = (payerId: string) => ({
  tableId,
  payerId,
  splitMode: "equal",
  memberWeights: {},
  exemptMemberId: null,
  funAdjustment: { type: "none" },
})
const members = (id = tableId) =>
  database
    .select()
    .from(schema.tableMembers)
    .where(eq(schema.tableMembers.tableId, id))
    .orderBy(schema.tableMembers.joinedAt, schema.tableMembers.id)
const table = async (id = tableId) =>
  (await database.select().from(schema.tables).where(eq(schema.tables.id, id)))[0]
const newBill = (extra: Record<string, unknown> = {}) => ({
  tableName: "二次会",
  eventDate: "2026-11-27",
  displayName: "つくった人",
  usePassword: false,
  billingSettings: DEFAULT_BILLING,
  requestId: randomUUID(),
  ...extra,
})

beforeAll(async () => {
  ;({ pg, database } = await createTestDatabase())
  state.db = database
}, 30000)
afterAll(async () => {
  await pg?.close()
})
beforeEach(async () => {
  owner = randomUUID()
  participant = randomUUID()
  guest = randomUUID()
  outsider = randomUUID()
  tableId = randomUUID()
  ownerMember = randomUUID()
  otherMember = randomUUID()
  guestMember = randomUUID()
  proxyMember = randomUUID()
  await database.insert(schema.users).values([
    { id: owner, nickname: "幹事" },
    { id: participant, nickname: "参加者" },
    { id: guest, nickname: "ゲスト", isGuestUser: true },
    { id: outsider, nickname: "部外者" },
  ])
  await database.insert(schema.tables).values({
    id: tableId,
    ownerUserId: owner,
    name: "検証の会",
    eventDate: new Date("2026-11-27"),
    inviteToken: randomUUID(),
    billingSettings: DEFAULT_BILLING,
  })
  const at = (minutes: number) => new Date(Date.UTC(2026, 10, 27, 9, minutes))
  await database.insert(schema.tableMembers).values([
    {
      id: ownerMember,
      tableId,
      userId: owner,
      displayName: "幹事",
      isMaster: true,
      joinedAt: at(0),
    },
    { id: otherMember, tableId, userId: participant, displayName: "参加者", joinedAt: at(1) },
    {
      id: guestMember,
      tableId,
      userId: guest,
      displayName: "ゲスト",
      isGuest: true,
      joinedAt: at(2),
    },
    {
      id: proxyMember,
      tableId,
      displayName: "名前だけ",
      isGuest: true,
      addedByUserId: owner,
      joinedAt: at(3),
    },
  ])
  state.userId = owner
  expect(
    (
      await addOrders(
        apiRequest("POST", {
          requestId: randomUUID(),
          orders: [
            {
              table_id: tableId,
              member_id: ownerMember,
              item_name: "生ビール",
              unit_price: 580,
              quantity: 2,
            },
          ],
        }),
      )
    ).status,
  ).toBe(200)
})

describe("deleting a bill", () => {
  it("is refused for members and outsiders and leaves the bill untouched", async () => {
    expect((await deleteTable(participant, tableId)).status).toBe(403)
    expect((await deleteTable(outsider, tableId)).status).toBe(403)
    expect((await deleteTable(owner, randomUUID())).status).toBe(403)
    state.userId = guest
    expect((await deleteRoute(apiRequest("DELETE"), context())).status).toBe(403)
    expect(await table()).toBeDefined()
    expect(
      await database.select().from(schema.orders).where(eq(schema.orders.tableId, tableId)),
    ).toHaveLength(1)
  })
  it("removes the bill with its members and orders for the organizer, also when archived", async () => {
    expect((await setArchived(owner, tableId, true)).status).toBe(200)
    expect((await deleteRoute(apiRequest("DELETE"), context())).status).toBe(200)
    expect(await table()).toBeUndefined()
    expect(await members()).toHaveLength(0)
    expect(
      await database.select().from(schema.orders).where(eq(schema.orders.tableId, tableId)),
    ).toHaveLength(0)
    expect((await deleteTable(owner, tableId)).status).toBe(403)
  })
})

describe("handing over the organizer role", () => {
  it("only the organizer can hand it over, and only to a member with an account", async () => {
    expect((await transferOwnership(participant, tableId, otherMember)).status).toBe(403)
    expect((await transferOwnership(outsider, tableId, otherMember)).status).toBe(403)
    expect(await (await transferOwnership(owner, tableId, proxyMember)).json()).toMatchObject({
      code: "owner_needs_account",
    })
    expect(await (await transferOwnership(owner, tableId, ownerMember)).json()).toMatchObject({
      code: "already_owner",
    })
    expect(await (await transferOwnership(owner, tableId, randomUUID())).json()).toMatchObject({
      code: "unknown_member",
    })
    expect((await table()).ownerUserId).toBe(owner)
    expect((await members()).filter(m => m.isMaster).map(m => m.id)).toEqual([ownerMember])
  })
  it("moves the role, the organizer mark and the organizer-only rights", async () => {
    const moved = await transferOwnership(owner, tableId, otherMember)
    expect(await moved.json()).toMatchObject({
      success: true,
      newOwnerName: "参加者",
      newOwnerIsGuest: false,
    })
    expect((await table()).ownerUserId).toBe(participant)
    expect((await members()).filter(m => m.isMaster).map(m => m.id)).toEqual([otherMember])
    // 前の幹事は参加者として残り、幹事だけの操作はできなくなる。
    expect((await getTable(owner, tableId)).status).toBe(200)
    expect((await settle(apiRequest("POST", settleBody(ownerMember)))).status).toBe(403)
    expect((await updateTable(owner, tableId, { name: "勝手に" })).status).toBe(403)
    expect((await deleteTable(owner, tableId)).status).toBe(403)
    expect((await transferOwnership(owner, tableId, ownerMember)).status).toBe(403)
    // 新しい幹事は精算でき、幹事の行は外せず、役を戻せる。
    state.userId = participant
    expect((await settle(apiRequest("POST", settleBody(otherMember)))).status).toBe(200)
    expect((await removeMember(participant, otherMember)).status).toBe(403)
    const lists = async (userId: string) =>
      (
        (await (await listTables(userId)).json()).tables as {
          id: string
          is_owner: boolean
          is_master: boolean
        }[]
      ).find(t => t.id === tableId)
    expect(await lists(participant)).toMatchObject({ is_owner: true, is_master: true })
    expect(await lists(owner)).toMatchObject({ is_owner: false, is_master: false })
    expect((await transferOwnership(participant, tableId, ownerMember)).status).toBe(200)
    expect((await table()).ownerUserId).toBe(owner)
    expect((await members()).filter(m => m.isMaster).map(m => m.id)).toEqual([ownerMember])
  })
  it("can hand the role to someone taking part without login, and is refused on an archived bill", async () => {
    expect(await (await transferOwnership(owner, tableId, guestMember)).json()).toMatchObject({
      newOwnerIsGuest: true,
    })
    expect((await table()).ownerUserId).toBe(guest)
    expect((await setArchived(guest, tableId, true)).status).toBe(200)
    expect((await transferOwnership(guest, tableId, ownerMember)).status).toBe(403)
    expect((await table()).ownerUserId).toBe(guest)
  })
})

describe("creating a bill for another organizer", () => {
  it("makes the chosen member the organizer and the creator a regular member", async () => {
    const created = await createTable(
      participant,
      false,
      newBill({ ownerMember: { tableId, memberId: ownerMember } }),
    )
    expect(created.status).toBe(200)
    const body = await created.json()
    expect(body).toMatchObject({ success: true, ownerName: "幹事" })
    expect((await table(body.tableId)).ownerUserId).toBe(owner)
    expect((await members(body.tableId)).map(m => [m.displayName, m.userId, m.isMaster])).toEqual([
      ["幹事", owner, true],
      ["つくった人", participant, false],
    ])
    // 幹事になった人の一覧に出て、その人だけが精算と削除をできる。
    const listed = (
      (await (await listTables(owner)).json()).tables as { id: string; is_owner: boolean }[]
    ).find(t => t.id === body.tableId)
    expect(listed).toMatchObject({ is_owner: true })
    expect((await deleteTable(participant, body.tableId)).status).toBe(403)
    expect((await deleteTable(owner, body.tableId)).status).toBe(200)
  })
  it("does not create twice on a retry, and copies the other members without duplicating the two accounts", async () => {
    const input = newBill({
      ownerMember: { tableId, memberId: ownerMember },
      copyMembersFromTableId: tableId,
    })
    const first = await (await createTable(participant, false, input)).json()
    const again = await (await createTable(participant, false, input)).json()
    expect(again).toMatchObject({ replayed: true, tableId: first.tableId })
    expect(first.copiedMembers).toBe(2)
    expect((await members(first.tableId)).map(m => [m.displayName, m.userId, m.isMaster])).toEqual([
      ["幹事", owner, true],
      ["つくった人", participant, false],
      ["ゲスト", null, false],
      ["名前だけ", null, false],
    ])
    expect(
      await database.select().from(schema.tables).where(eq(schema.tables.ownerUserId, owner)),
    ).toHaveLength(2)
  })
  it("refuses a name-only member, a stranger's bill and an unknown member; choosing yourself is a normal bill", async () => {
    expect(
      await (
        await createTable(
          participant,
          false,
          newBill({ ownerMember: { tableId, memberId: proxyMember } }),
        )
      ).json(),
    ).toMatchObject({ code: "owner_needs_account" })
    expect(
      await (
        await createTable(
          outsider,
          false,
          newBill({ ownerMember: { tableId, memberId: ownerMember } }),
        )
      ).json(),
    ).toMatchObject({ code: "owner_source_forbidden" })
    expect(
      await (
        await createTable(
          participant,
          false,
          newBill({ ownerMember: { tableId, memberId: randomUUID() } }),
        )
      ).json(),
    ).toMatchObject({ code: "unknown_member" })
    expect(
      await database.select().from(schema.tables).where(eq(schema.tables.ownerUserId, owner)),
    ).toHaveLength(1)
    expect(
      await database.select().from(schema.tables).where(eq(schema.tables.ownerUserId, outsider)),
    ).toHaveLength(0)
    const mine = await (
      await createTable(
        participant,
        false,
        newBill({ ownerMember: { tableId, memberId: otherMember } }),
      )
    ).json()
    expect(mine).toMatchObject({ success: true, ownerName: null })
    expect((await table(mine.tableId)).ownerUserId).toBe(participant)
    expect((await members(mine.tableId)).map(m => [m.userId, m.isMaster])).toEqual([
      [participant, true],
    ])
  })
  it("puts the creator first and the copied names after, in the order of the earlier bill", async () => {
    const body = await (
      await createTable(owner, false, newBill({ copyMembersFromTableId: tableId }))
    ).json()
    expect((await members(body.tableId)).map(m => m.displayName)).toEqual([
      "つくった人",
      "参加者",
      "ゲスト",
      "名前だけ",
    ])
  })
})
