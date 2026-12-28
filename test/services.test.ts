import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import type { PGlite } from "@electric-sql/pglite"
import { and, eq, isNull } from "drizzle-orm"
import * as schema from "@/lib/db/schema"
import { DEFAULT_BILLING } from "@/lib/utils/billing"
import { apiRequest, createTestDatabase, type TestDatabase } from "./helpers/pglite"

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
import {
  GET as getMenu,
  POST as saveMenu,
  PATCH as editMenu,
} from "@/app/api/tables/[id]/menu/route"
import {
  POST as addOrders,
  PATCH as patchShared,
  DELETE as deleteShared,
} from "@/app/api/orders/route"
import { joinOrAddMember, renameMember } from "@/lib/services/members"
import { createMenuItems } from "@/lib/services/menu"
import { createOrders, mutateOrder } from "@/lib/services/orders"
import { createTable, getTable, setRecordSharing, updateTable } from "@/lib/services/tables"
import { getRecordByToken } from "@/lib/services/record"
import { setPaymentPaid } from "@/lib/services/settlement"
import { groupMenuByCategory } from "@/lib/menu/types"

let pg: PGlite
let database: TestDatabase
let owner: string,
  participant: string,
  outsider: string,
  tableId: string,
  ownerMember: string,
  otherMember: string,
  thirdMember: string
const context = (id = tableId) => ({ params: Promise.resolve({ id }) })
const shareRecord = (enabled: boolean) => setRecordSharing(state.userId!, tableId, enabled)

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
  outsider = randomUUID()
  tableId = randomUUID()
  ownerMember = randomUUID()
  otherMember = randomUUID()
  thirdMember = randomUUID()
  await database.insert(schema.users).values([
    { id: owner, nickname: "幹事", email: `${owner}@example.invalid` },
    { id: participant, nickname: "参加者" },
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
  await database.insert(schema.tableMembers).values([
    { id: ownerMember, tableId, userId: owner, displayName: "幹事", isMaster: true },
    { id: otherMember, tableId, userId: participant, displayName: "参加者" },
    { id: thirdMember, tableId, displayName: "名前だけ", isGuest: true, addedByUserId: owner },
  ])
  state.userId = owner
})

async function sharedDish(memberIds: string[], price = 1000) {
  const response = await addOrders(
    apiRequest("POST", {
      requestId: randomUUID(),
      orders: [
        {
          table_id: tableId,
          member_id: memberIds[0],
          member_ids: memberIds,
          item_name: "刺身",
          unit_price: price,
          quantity: 1,
        },
      ],
    }),
  )
  expect(response.status).toBe(200)
  const rows = (await response.json()).data as {
    id: string
    sharedGroupId: string
    updatedAt: string
    memberId: string
    lineTotal: number
  }[]
  return {
    groupId: rows[0].sharedGroupId,
    expected: rows.map(row => ({ id: row.id, updatedAt: new Date(row.updatedAt).toISOString() })),
    rows,
  }
}
const activeGroup = (groupId: string) =>
  database
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.sharedGroupId, groupId), isNull(schema.orders.deletedAt)))

describe("menu categories", () => {
  it("keeps the category and the saved order, and groups uncategorized items last", async () => {
    const items = [
      { name: "生ビール", unitPrice: 580, category: "飲み物" },
      { name: "枝豆", unitPrice: 380, category: "一品料理" },
      { name: "ハイボール", unitPrice: 480, category: "飲み物" },
      { name: "お通し替え", unitPrice: 100 },
    ]
    expect(
      (
        await saveMenu(
          apiRequest("POST", { requestId: randomUUID(), billingVersion: 0, items }),
          context(),
        )
      ).status,
    ).toBe(200)
    const listed = (await (await getMenu(apiRequest("GET"), context())).json()).items as {
      id: string
      name: string
      category: string | null
      version: number
    }[]
    expect(listed.map(item => item.name)).toEqual(["生ビール", "枝豆", "ハイボール", "お通し替え"])
    expect(
      groupMenuByCategory(listed).map(group => [
        group.category,
        group.items.map(item => item.name),
      ]),
    ).toEqual([
      ["飲み物", ["生ビール", "ハイボール"]],
      ["一品料理", ["枝豆"]],
      [null, ["お通し替え"]],
    ])
    const edamame = listed.find(item => item.name === "枝豆")!
    expect(
      (
        await editMenu(
          apiRequest("PATCH", {
            id: edamame.id,
            version: edamame.version,
            billingVersion: 0,
            name: "枝豆",
            unitPrice: 400,
            category: "おつまみ",
          }),
          context(),
        )
      ).status,
    ).toBe(200)
    const after = (await (await getMenu(apiRequest("GET"), context())).json()).items as {
      name: string
      category: string | null
      unitPrice: number
    }[]
    expect(after.find(item => item.name === "枝豆")).toMatchObject({
      category: "おつまみ",
      unitPrice: 400,
    })
  })
  it("saves a menu from the AI connector once, skips duplicates and can replace it", async () => {
    const requestId = randomUUID()
    const items = [
      { name: "唐揚げ", unitPrice: 680, category: "揚げ物" },
      { name: "ポテト", unitPrice: 480, category: "揚げ物" },
    ]
    const options = { skipDuplicates: true, ignoreBillingVersion: true } as const
    expect(
      await (
        await createMenuItems(owner, tableId, { requestId, billingVersion: 99, items }, options)
      ).json(),
    ).toMatchObject({ added: 2, skipped: 0 })
    expect(
      await (
        await createMenuItems(owner, tableId, { requestId, billingVersion: 99, items }, options)
      ).json(),
    ).toMatchObject({ replayed: true })
    expect(
      await (
        await createMenuItems(
          owner,
          tableId,
          {
            requestId: randomUUID(),
            billingVersion: 0,
            items: [...items, { name: "春巻き", unitPrice: 520, category: "揚げ物" }],
          },
          options,
        )
      ).json(),
    ).toMatchObject({ added: 1, skipped: 2 })
    const replaced = await (
      await createMenuItems(
        owner,
        tableId,
        { requestId: randomUUID(), billingVersion: 0, items: [{ name: "冷奴", unitPrice: 300 }] },
        { ...options, mode: "replace" },
      )
    ).json()
    expect(replaced).toMatchObject({ added: 1, removed: 3 })
    const active = await database
      .select()
      .from(schema.menuItems)
      .where(and(eq(schema.menuItems.tableId, tableId), isNull(schema.menuItems.deletedAt)))
    expect(active.map(item => item.name)).toEqual(["冷奴"])
    expect(
      (
        await createMenuItems(
          outsider,
          tableId,
          { requestId: randomUUID(), billingVersion: 0, items },
          options,
        )
      ).status,
    ).toBe(403)
  })
})

describe("shared dishes", () => {
  it("re-splits the same total among a new set of members", async () => {
    const dish = await sharedDish([ownerMember, otherMember])
    const response = await patchShared(
      apiRequest("PATCH", {
        tableId,
        sharedGroupId: dish.groupId,
        expected: dish.expected,
        memberIds: [otherMember, thirdMember, ownerMember],
      }),
    )
    expect(response.status).toBe(200)
    const rows = await activeGroup(dish.groupId)
    expect(rows).toHaveLength(3)
    expect(rows.reduce((sum, row) => sum + row.lineTotal, 0)).toBe(1000)
    expect(Object.fromEntries(rows.map(row => [row.memberId, row.lineTotal]))).toEqual({
      [otherMember]: 334,
      [thirdMember]: 333,
      [ownerMember]: 333,
    })
    expect(
      rows.every(row => row.sourceUnitPrice === 1000 && row.sourceQuantity === 1 && row.isShared),
    ).toBe(true)
    // 古い版のままの組み替えと、1人だけへの組み替えは通さない。
    expect(
      (
        await patchShared(
          apiRequest("PATCH", {
            tableId,
            sharedGroupId: dish.groupId,
            expected: dish.expected,
            memberIds: [ownerMember, otherMember],
          }),
        )
      ).status,
    ).toBe(409)
    expect(
      (
        await patchShared(
          apiRequest("PATCH", {
            tableId,
            sharedGroupId: dish.groupId,
            expected: dish.expected,
            memberIds: [ownerMember],
          }),
        )
      ).status,
    ).toBe(400)
  })
  it("drops a member who leaves the dish and keeps the others' rows", async () => {
    const dish = await sharedDish([ownerMember, otherMember, thirdMember], 900)
    expect(
      (
        await patchShared(
          apiRequest("PATCH", {
            tableId,
            sharedGroupId: dish.groupId,
            expected: dish.expected,
            memberIds: [ownerMember, otherMember],
          }),
        )
      ).status,
    ).toBe(200)
    const rows = await activeGroup(dish.groupId)
    expect(rows.map(row => row.lineTotal).sort()).toEqual([450, 450])
    expect(rows.map(row => row.id).sort()).toEqual(
      dish.rows
        .filter(row => row.memberId !== thirdMember)
        .map(row => row.id)
        .sort(),
    )
  })
  it("deletes the whole dish for a participant, not for an outsider", async () => {
    const dish = await sharedDish([ownerMember, otherMember])
    state.userId = outsider
    expect(
      (
        await deleteShared(
          apiRequest("DELETE", { tableId, sharedGroupId: dish.groupId, expected: dish.expected }),
        )
      ).status,
    ).toBe(403)
    state.userId = owner
    expect(
      (
        await deleteShared(
          apiRequest("DELETE", { tableId, sharedGroupId: dish.groupId, expected: dish.expected }),
        )
      ).status,
    ).toBe(200)
    expect(await activeGroup(dish.groupId)).toHaveLength(0)
  })
})

// 応答が届かなかった注文を送り直すまでの間に、ほかの人が一覧を変えることがある。
describe("repeating an order after the list has changed", () => {
  const order = (item_name: string, ...people: string[]) => ({
    table_id: tableId,
    member_id: people[0],
    ...(people.length > 1 ? { member_ids: people } : {}),
    item_name,
    unit_price: 600,
    quantity: 1,
  })
  const active = () =>
    database
      .select()
      .from(schema.orders)
      .where(and(eq(schema.orders.tableId, tableId), isNull(schema.orders.deletedAt)))

  it("reports it as registered until nothing of it remains", async () => {
    const orders = [order("枝豆", ownerMember), order("唐揚げ", ownerMember)]
    const send = () => createOrders(owner, { requestId, orders })
    const requestId = randomUUID()
    expect((await send()).status).toBe(200)
    const [first, second] = await active()
    expect((await mutateOrder(participant, first.id, null)).status).toBe(200)
    expect(await (await send()).json()).toMatchObject({ replayed: true, data: [{ id: second.id }] })
    expect(await active()).toHaveLength(1)
    expect((await mutateOrder(participant, second.id, null)).status).toBe(200)
    expect((await send()).status).toBe(409)
    expect(await active()).toHaveLength(0)
  })
  it("reports a dish as registered even when other people share it now", async () => {
    const newcomer = await joinOrAddMember(owner, false, {
      tableId,
      displayName: "途中参加",
      isGuest: true,
    })
    const body = { requestId: randomUUID(), orders: [order("鍋", ownerMember, otherMember)] }
    const { data } = await (await createOrders(owner, body)).json()
    const reassigned = await patchShared(
      apiRequest("PATCH", {
        tableId,
        sharedGroupId: data[0].sharedGroupId,
        expected: data.map((row: { id: string; updatedAt: string }) => ({
          id: row.id,
          updatedAt: row.updatedAt,
        })),
        memberIds: [thirdMember, (await newcomer.json()).memberId],
      }),
    )
    expect(reassigned.status).toBe(200)
    expect(await (await createOrders(owner, body)).json()).toMatchObject({ replayed: true })
    const rows = await active()
    expect(rows).toHaveLength(2)
    expect(rows.reduce((sum, row) => sum + row.lineTotal, 0)).toBe(600)
  })
})

describe("bills", () => {
  it("copies the other members of an earlier bill by name only", async () => {
    const created = await createTable(owner, false, {
      tableName: "二次会",
      eventDate: "2026-11-27",
      displayName: "幹事",
      usePassword: false,
      billingSettings: DEFAULT_BILLING,
      requestId: randomUUID(),
      copyMembersFromTableId: tableId,
    })
    expect(created.status).toBe(200)
    const body = await created.json()
    expect(body.copiedMembers).toBe(2)
    const members = await database
      .select()
      .from(schema.tableMembers)
      .where(eq(schema.tableMembers.tableId, body.tableId))
    expect(members.map(m => [m.displayName, m.userId, m.isMaster]).sort()).toEqual(
      [
        ["参加者", null, false],
        ["名前だけ", null, false],
        ["幹事", owner, true],
      ].sort(),
    )
    const refused = await createTable(outsider, false, {
      tableName: "勝手に",
      eventDate: "2026-11-27",
      displayName: "部外者",
      usePassword: false,
      billingSettings: DEFAULT_BILLING,
      requestId: randomUUID(),
      copyMembersFromTableId: tableId,
    })
    expect(refused.status).toBe(403)
    expect(
      await database.select().from(schema.tables).where(eq(schema.tables.ownerUserId, outsider)),
    ).toHaveLength(0)
  })
  it("answers a repeated creation even after the copied bill is out of reach", async () => {
    const data = {
      tableName: "二次会",
      eventDate: "2026-11-27",
      displayName: "参加者",
      usePassword: false,
      billingSettings: DEFAULT_BILLING,
      requestId: randomUUID(),
      copyMembersFromTableId: tableId,
    }
    const first = await (await createTable(participant, false, data)).json()
    await database.delete(schema.tableMembers).where(eq(schema.tableMembers.id, otherMember))
    const again = await createTable(participant, false, data)
    expect(again.status).toBe(200)
    expect(await again.json()).toMatchObject({ replayed: true, tableId: first.tableId })
    const refused = await createTable(participant, false, { ...data, requestId: randomUUID() })
    expect(refused.status).toBe(403)
    expect(
      await database.select().from(schema.tables).where(eq(schema.tables.ownerUserId, participant)),
    ).toHaveLength(1)
  })
  it("does not call a creation refused when the database fails", async () => {
    const working = state.db
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    state.db = {
      transaction: async () => {
        throw new Error("connection lost")
      },
    }
    try {
      const response = await createTable(owner, false, {
        tableName: "二次会",
        eventDate: "2026-11-27",
        displayName: "幹事",
        usePassword: false,
        billingSettings: DEFAULT_BILLING,
        requestId: randomUUID(),
      })
      expect(response.status).toBe(503)
    } finally {
      state.db = working
      log.mockRestore()
    }
  })
  it("adds a named participant once however often the same request arrives", async () => {
    const data = { tableId, displayName: "ひなた", isGuest: true, requestId: randomUUID() }
    const add = (userId: string, change: object = {}) =>
      joinOrAddMember(userId, false, { ...data, ...change })
    const named = async () =>
      (
        await database
          .select()
          .from(schema.tableMembers)
          .where(eq(schema.tableMembers.tableId, tableId))
      ).filter(member => member.displayName === "ひなた").length
    const first = await (await add(participant)).json()
    expect(await (await add(participant)).json()).toEqual({
      success: true,
      replayed: true,
      memberId: first.memberId,
    })
    expect(await named()).toBe(1)
    expect((await add(owner)).status).toBe(409)
    expect((await add(outsider)).status).toBe(403)
    expect(await named()).toBe(1)
    expect((await add(participant, { requestId: randomUUID() })).status).toBe(200)
    expect(await named()).toBe(2)
    // 追加したあとに名前が直されても、送り直しでもう1人は増えない。
    expect((await renameMember(owner, first.memberId, "日向")).status).toBe(200)
    expect(await (await add(participant)).json()).toMatchObject({
      replayed: true,
      memberId: first.memberId,
    })
    expect(await named()).toBe(1)
  })
  it("lets only the organizer set the payee note", async () => {
    expect((await updateTable(participant, tableId, { payeeNote: "PayPay: someone" })).status).toBe(
      403,
    )
    expect((await updateTable(owner, tableId, { payeeNote: "  PayPay: kanji  " })).status).toBe(200)
    expect((await (await getTable(participant, tableId)).json()).payee_note).toBe("PayPay: kanji")
    expect((await updateTable(owner, tableId, { payeeNote: "" })).status).toBe(200)
    expect((await (await getTable(owner, tableId)).json()).payee_note).toBeNull()
  })
})

describe("record page", () => {
  it("is off until the organizer shares it, and stops working when sharing is turned off", async () => {
    state.userId = participant
    expect((await shareRecord(true)).status).toBe(403)
    state.userId = owner
    const first = (await (await shareRecord(true)).json()).record_token as string
    expect(first).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect((await (await shareRecord(true)).json()).record_token).toBe(first)
    expect(await getRecordByToken(first)).not.toBeNull()
    expect((await (await shareRecord(false)).json()).record_token).toBeNull()
    expect(await getRecordByToken(first)).toBeNull()
    const second = (await (await shareRecord(true)).json()).record_token as string
    expect(second).not.toBe(first)
    expect(await getRecordByToken("x".repeat(32))).toBeNull()
    expect(await getRecordByToken("../etc")).toBeNull()
  })
  it("shows orders, amounts and paid status without any identifier or secret", async () => {
    await database
      .update(schema.tables)
      .set({
        billingSettings: { taxMode: "excluded", taxRate: 10, coverCount: 2, coverUnitPrice: 300 },
        payeeNote: "PayPay: kanji",
      })
      .where(eq(schema.tables.id, tableId))
    await database.delete(schema.tableMembers).where(eq(schema.tableMembers.id, thirdMember))
    expect(
      (
        await addOrders(
          apiRequest("POST", {
            requestId: randomUUID(),
            orders: [
              {
                table_id: tableId,
                member_id: ownerMember,
                item_name: "ビール",
                unit_price: 500,
                quantity: 2,
              },
            ],
          }),
        )
      ).status,
    ).toBe(200)
    const token = (await (await shareRecord(true)).json()).record_token as string
    const before = (await getRecordByToken(token))!
    expect(before.settlement).toBe("none")
    expect(before.bill.totalAmount).toBe(1760)
    expect(before.members.map(m => m.amount)).toEqual([null, null])
    expect(
      (
        await settle(
          apiRequest("POST", {
            tableId,
            payerId: ownerMember,
            splitMode: "equal",
            memberWeights: {},
            exemptMemberId: null,
            funAdjustment: { type: "none" },
          }),
        )
      ).status,
    ).toBe(200)
    const [payment] = await database
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.tableId, tableId))
    expect((await setPaymentPaid(participant, payment.id, true)).status).toBe(200)
    const record = (await getRecordByToken(token))!
    expect(record).toMatchObject({
      name: "検証の会",
      eventDate: "2026-11-27",
      settlement: "confirmed",
      payerName: "幹事",
      payeeNote: "PayPay: kanji",
    })
    // 同時に登録した参加者の並びは決まらないので、受け取り役を先にして比べる。
    expect([...record.members].sort((x, y) => Number(y.isPayer) - Number(x.isPayer))).toEqual([
      {
        name: "幹事",
        isPayer: true,
        amount: 880,
        paid: null,
        orderSubtotal: 1000,
        orders: [{ itemName: "ビール", quantity: 2, amount: 1000, sharedWith: null }],
      },
      { name: "参加者", isPayer: false, amount: 880, paid: true, orderSubtotal: 0, orders: [] },
    ])
    expect(record.transfers).toEqual([{ from: "参加者", to: "幹事", amount: 880, isPaid: true }])
    const text = JSON.stringify(record)
    for (const secret of [
      owner,
      participant,
      tableId,
      ownerMember,
      token,
      "example.invalid",
      "inviteToken",
      "invite",
    ])
      expect(text).not.toContain(secret)
    // 精算のあとに注文が増えたら、その旨が分かる。
    expect(
      (
        await addOrders(
          apiRequest("POST", {
            requestId: randomUUID(),
            orders: [
              {
                table_id: tableId,
                member_id: otherMember,
                item_name: "追加",
                unit_price: 300,
                quantity: 1,
              },
            ],
          }),
        )
      ).status,
    ).toBe(200)
    expect((await getRecordByToken(token))!.settlement).toBe("stale")
  })
})
