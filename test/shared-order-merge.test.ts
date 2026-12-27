import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import type { PGlite } from "@electric-sql/pglite"
import { and, eq, isNull } from "drizzle-orm"
import * as schema from "@/lib/db/schema"
import { DEFAULT_BILLING } from "@/lib/utils/billing"
import { apiRequest, createTestDatabase, type TestDatabase } from "./helpers/pglite"

// 1人が2つのアカウントで同じ会計に参加し、あとで1つにまとめたとき、
// シェアした料理が1人1行のままで、料理の合計とほかの人の負担額が変わらないことを確かめる。

const state = vi.hoisted(() => ({ db: null as unknown, userId: "", guestToken: "" }))
vi.mock("@/lib/db", () => ({
  get db() {
    return state.db
  },
}))
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: state.userId } }) }))
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: state.guestToken }) }),
}))
vi.mock("@/lib/security/rate-limit", () => ({
  clientKey: () => "test",
  rateLimit: async () => ({ allowed: true }),
  rateLimitHeaders: () => ({}),
}))

import { POST as linkGuest } from "@/app/api/auth/link-guest/route"
import { mergeUserInto } from "@/lib/services/account-merge"
import {
  createOrders,
  reassignSharedOrder,
  updateSharedOrder,
  type OrdersBody,
} from "@/lib/services/orders"

let pg: PGlite
let database: TestDatabase
let owner: string, second: string, tableId: string
let a: string, a2: string, b: string

beforeAll(async () => {
  ;({ pg, database } = await createTestDatabase())
  state.db = database
}, 30000)
afterAll(async () => {
  await pg?.close()
})
beforeEach(async () => {
  owner = randomUUID()
  second = randomUUID()
  tableId = randomUUID()
  a = randomUUID()
  a2 = randomUUID()
  b = randomUUID()
  state.userId = owner
  state.guestToken = randomUUID()
  await database.insert(schema.users).values([
    { id: owner, nickname: "A" },
    {
      id: second,
      nickname: "Aの2つ目",
      isGuestUser: true,
      guestToken: state.guestToken,
      guestTokenExpiresAt: new Date(Date.now() + 3600000),
    },
  ])
  await database.insert(schema.tables).values({
    id: tableId,
    ownerUserId: owner,
    name: "2つのアカウントで参加した会",
    eventDate: new Date("2026-12-27"),
    inviteToken: randomUUID(),
    billingSettings: DEFAULT_BILLING,
  })
  await database.insert(schema.tableMembers).values([
    { id: a, tableId, userId: owner, displayName: "A", isMaster: true },
    { id: a2, tableId, userId: second, displayName: "Aの2つ目", isGuest: true },
    { id: b, tableId, displayName: "B", isGuest: true, addedByUserId: owner },
  ])
})

const active = () =>
  database
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.tableId, tableId), isNull(schema.orders.deletedAt)))
    .orderBy(schema.orders.lineTotal)
const total = (rows: { lineTotal: number }[]) => rows.reduce((sum, row) => sum + row.lineTotal, 0)
const shares = (rows: { memberId: string; lineTotal: number }[]) =>
  rows.map(row => [row.memberId === a ? "a" : row.memberId === b ? "b" : "a2", row.lineTotal])
const dish = (memberIds: string[], unitPrice = 1000, quantity = 1): OrdersBody => ({
  requestId: randomUUID(),
  orders: [
    {
      table_id: tableId,
      member_id: memberIds[0],
      member_ids: memberIds,
      item_name: "鍋",
      unit_price: unitPrice,
      quantity,
    },
  ],
})
const versions = (rows: { id: string; updatedAt: Date }[]) =>
  rows.map(row => ({ id: row.id, updatedAt: row.updatedAt.toISOString() }))
async function reassign(memberIds: string[]) {
  const rows = await active()
  return reassignSharedOrder(owner, {
    tableId,
    sharedGroupId: rows[0].sharedGroupId!,
    expected: versions(rows),
    memberIds,
  })
}

describe.each([
  [
    "linking a guest",
    async () => {
      expect((await linkGuest(apiRequest("POST", { guestToken: state.guestToken }))).status).toBe(
        200,
      )
    },
  ],
  [
    "merging a LINE account",
    async () => {
      await database.transaction(tx => mergeUserInto(tx as never, second, owner))
    },
  ],
])("shared dishes after %s", (_, merge) => {
  it("combines one person's two shares and keeps the total through later changes", async () => {
    expect((await createOrders(owner, dish([a, a2, b]))).status).toBe(200)
    expect(shares(await active())).toEqual(
      expect.arrayContaining([
        ["a", 334],
        ["a2", 333],
        ["b", 333],
      ]),
    )
    await merge()
    expect(shares(await active())).toEqual([
      ["b", 333],
      ["a", 667],
    ])
    expect((await reassign([a, b])).status).toBe(200)
    expect(shares(await active())).toEqual(
      expect.arrayContaining([
        ["a", 500],
        ["b", 500],
      ]),
    )
    expect(total(await active())).toBe(1000)
  })
  it("turns a dish shared only by the two accounts into one ordinary order", async () => {
    expect((await createOrders(owner, dish([a, a2], 501, 3))).status).toBe(200)
    await merge()
    const rows = await active()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      memberId: a,
      unitPrice: 501,
      quantity: 3,
      lineTotal: 1503,
      isShared: false,
      sharedGroupId: null,
    })
  })
  it("keeps the amount when the original unit price is no longer known", async () => {
    expect((await createOrders(owner, dish([a, a2]))).status).toBe(200)
    const rows = await active()
    expect(
      (
        await updateSharedOrder(owner, {
          tableId,
          sharedGroupId: rows[0].sharedGroupId!,
          expected: versions(rows),
          itemName: "鍋",
          totalAmount: 1301,
        })
      ).status,
    ).toBe(200)
    await merge()
    expect(await active()).toEqual([
      expect.objectContaining({
        memberId: a,
        unitPrice: 1301,
        quantity: 1,
        lineTotal: 1301,
        sharedGroupId: null,
      }),
    ])
  })
  it("moves other dishes without combining or restoring them", async () => {
    for (const people of [
      [a, b],
      [a2, b],
    ])
      expect((await createOrders(owner, dish(people))).status).toBe(200)
    const deleted = dish([a, a2, b], 900)
    expect((await createOrders(owner, deleted)).status).toBe(200)
    await database
      .update(schema.orders)
      .set({ deletedAt: new Date() })
      .where(and(eq(schema.orders.tableId, tableId), eq(schema.orders.lineTotal, 300)))
    await merge()
    const rows = await active()
    expect(shares(rows).sort()).toEqual([
      ["a", 500],
      ["a", 500],
      ["b", 500],
      ["b", 500],
    ])
    expect(new Set(rows.map(row => row.sharedGroupId)).size).toBe(2)
  })
  it("does not add the dish again when the original request is resent", async () => {
    const body = dish([a, a2, b])
    expect((await createOrders(owner, body)).status).toBe(200)
    await merge()
    // 合算で消えた行があるので、一覧の確認を求める。注文は増えない。
    expect((await createOrders(owner, body)).status).toBe(409)
    expect(total(await active())).toBe(1000)
  })
})

it("refuses a second row for one person in the same dish", async () => {
  expect((await createOrders(owner, dish([a, a2, b]))).status).toBe(200)
  // 合算せずに持ち主だけを書き換えると、1人に2行できる。データベースの制約で止める。
  const rewrite = database
    .update(schema.orders)
    .set({ memberId: a })
    .where(eq(schema.orders.memberId, a2))
  await expect(rewrite).rejects.toMatchObject({
    cause: { code: "23505", constraint: "orders_shared_group_member_unique" },
  })
  expect(shares(await active())).toEqual(
    expect.arrayContaining([
      ["a", 334],
      ["a2", 333],
      ["b", 333],
    ]),
  )
})
