import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import type { PGlite } from "@electric-sql/pglite"
import { and, eq, isNull } from "drizzle-orm"
import * as schema from "@/lib/db/schema"
import { DEFAULT_BILLING } from "@/lib/utils/billing"
import { formatBillExport } from "@/lib/utils/export-bill"
import { apiRequest, createTestDatabase, type TestDatabase } from "./helpers/pglite"

// 会計の参加者なら、だれの注文でも操作できる。名前の変更・会計名・アーカイブ・タクシー・書き出しの処理も確かめる。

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
  POST as addOrders,
  PATCH as patchShared,
  DELETE as deleteShared,
} from "@/app/api/orders/route"
import { POST as archiveRoute } from "@/app/api/tables/archive/route"
import { GET as getTaxi, POST as saveTaxi } from "@/app/api/taxi-records/route"
import { mutateOrder } from "@/lib/services/orders"
import { renameMember } from "@/lib/services/members"
import { getTable, setArchived, updateTable } from "@/lib/services/tables"
import { getRecordForMember } from "@/lib/services/record"
import { getSettlement } from "@/lib/services/settlement"
import { getTaxiRecord, saveTaxiRecord, taxiSaveSchema } from "@/lib/services/taxi"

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
})

async function order(memberIds: string[], name: string, price: number, quantity = 1) {
  const response = await addOrders(
    apiRequest("POST", {
      requestId: randomUUID(),
      orders: [
        {
          table_id: tableId,
          member_id: memberIds[0],
          ...(memberIds.length > 1 ? { member_ids: memberIds } : {}),
          item_name: name,
          unit_price: price,
          quantity,
        },
      ],
    }),
  )
  expect(response.status).toBe(200)
  return (await response.json()).data as {
    id: string
    sharedGroupId: string | null
    updatedAt: string
    memberId: string
    lineTotal: number
  }[]
}
const iso = (value: string) => new Date(value).toISOString()
const activeOrders = () =>
  database
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.tableId, tableId), isNull(schema.orders.deletedAt)))

describe("anyone in the bill can work on anyone's orders", () => {
  it("lets a guest add an order in the organizer's name", async () => {
    state.userId = guest
    const [row] = await order([ownerMember], "幹事の分", 500)
    expect(row.memberId).toBe(ownerMember)
  })
  it("lets a participant and a guest edit, move and delete an order entered by the organizer", async () => {
    const [mine] = await order([ownerMember], "生ビール", 580)
    const edited = await mutateOrder(participant, mine.id, {
      unit_price: 600,
      expected_updated_at: iso(mine.updatedAt),
    })
    expect(edited.status).toBe(200)
    const afterEdit = (await edited.json()).data as { lineTotal: number; updatedAt: string }
    expect(afterEdit.lineTotal).toBe(600)
    // 名前だけの参加者（幹事が足した人）へ、ゲストが付け替える。
    const moved = await mutateOrder(guest, mine.id, {
      member_id: proxyMember,
      expected_updated_at: iso(afterEdit.updatedAt),
    })
    expect(moved.status).toBe(200)
    expect(((await moved.json()).data as { memberId: string }).memberId).toBe(proxyMember)
    expect((await mutateOrder(guest, mine.id, null)).status).toBe(200)
    expect(await activeOrders()).toHaveLength(0)
  })
  it("still refuses people outside the bill, stale edits and members of another bill", async () => {
    const [mine] = await order([ownerMember], "生ビール", 580)
    expect(
      (
        await mutateOrder(outsider, mine.id, {
          unit_price: 1,
          expected_updated_at: iso(mine.updatedAt),
        })
      ).status,
    ).toBe(403)
    expect((await mutateOrder(outsider, mine.id, null)).status).toBe(403)
    expect(
      (
        await mutateOrder(participant, mine.id, {
          unit_price: 1,
          expected_updated_at: new Date(0).toISOString(),
        })
      ).status,
    ).toBe(409)
    expect(
      (
        await mutateOrder(participant, mine.id, {
          member_id: randomUUID(),
          expected_updated_at: iso(mine.updatedAt),
        })
      ).status,
    ).toBe(400)
    expect((await activeOrders())[0].lineTotal).toBe(580)
  })
  it("lets a participant change, re-share and delete a dish shared by others", async () => {
    const rows = await order([ownerMember, proxyMember], "刺身", 1000)
    const groupId = rows[0].sharedGroupId!
    const expected = () =>
      activeOrders().then(list =>
        list
          .filter(row => row.sharedGroupId === groupId)
          .map(row => ({ id: row.id, updatedAt: row.updatedAt.toISOString() })),
      )
    state.userId = guest
    expect(
      (
        await patchShared(
          apiRequest("PATCH", {
            tableId,
            sharedGroupId: groupId,
            expected: await expected(),
            itemName: "刺身盛り",
            totalAmount: 1200,
          }),
        )
      ).status,
    ).toBe(200)
    expect(
      (
        await patchShared(
          apiRequest("PATCH", {
            tableId,
            sharedGroupId: groupId,
            expected: await expected(),
            memberIds: [ownerMember, otherMember, guestMember],
          }),
        )
      ).status,
    ).toBe(200)
    expect((await activeOrders()).map(row => row.lineTotal).sort()).toEqual([400, 400, 400])
    state.userId = outsider
    expect(
      (
        await deleteShared(
          apiRequest("DELETE", { tableId, sharedGroupId: groupId, expected: await expected() }),
        )
      ).status,
    ).toBe(403)
    state.userId = participant
    expect(
      (
        await deleteShared(
          apiRequest("DELETE", { tableId, sharedGroupId: groupId, expected: await expected() }),
        )
      ).status,
    ).toBe(200)
    expect(await activeOrders()).toHaveLength(0)
  })
  it("keeps settling for the organizer only", async () => {
    await order([ownerMember], "生ビール", 580)
    const body = {
      tableId,
      payerId: ownerMember,
      splitMode: "equal",
      memberWeights: {},
      exemptMemberId: null,
      funAdjustment: { type: "none" },
    }
    state.userId = participant
    expect((await settle(apiRequest("POST", body))).status).toBe(403)
    state.userId = owner
    expect((await settle(apiRequest("POST", body))).status).toBe(200)
  })
})

describe("member names", () => {
  it("lets the organizer fix a name-only member, and the member themself their own name", async () => {
    const renamed = await renameMember(owner, proxyMember, "  田中  ")
    expect(await renamed.json()).toMatchObject({
      displayName: "田中",
      previousName: "名前だけ",
      settlementNeedsRecalculation: false,
    })
    expect((await renameMember(guest, guestMember, "ゲスト2")).status).toBe(200)
    const names = await database
      .select({ id: schema.tableMembers.id, name: schema.tableMembers.displayName })
      .from(schema.tableMembers)
      .where(eq(schema.tableMembers.tableId, tableId))
    expect(Object.fromEntries(names.map(row => [row.id, row.name]))).toMatchObject({
      [proxyMember]: "田中",
      [guestMember]: "ゲスト2",
    })
  })
  it("refuses other people's names, outsiders and empty or long names", async () => {
    expect((await renameMember(participant, ownerMember, "乗っ取り")).status).toBe(403)
    expect((await renameMember(participant, proxyMember, "乗っ取り")).status).toBe(403)
    expect((await renameMember(outsider, proxyMember, "乗っ取り")).status).toBe(403)
    expect((await renameMember(owner, proxyMember, "   ")).status).toBe(400)
    expect((await renameMember(owner, proxyMember, "あ".repeat(51))).status).toBe(400)
    expect((await renameMember(owner, randomUUID(), "だれか")).status).toBe(404)
  })
  it("marks a confirmed settlement for recalculation after a rename", async () => {
    await order([ownerMember], "生ビール", 580)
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
    expect((await (await getSettlement(owner, tableId)).json()).needsRecalculation).toBe(false)
    expect(await (await renameMember(owner, proxyMember, "田中")).json()).toMatchObject({
      settlementNeedsRecalculation: true,
    })
    expect((await (await getSettlement(owner, tableId)).json()).needsRecalculation).toBe(true)
  })
})

describe("bill name, date and archive", () => {
  it("lets only the organizer rename the bill or change its date", async () => {
    expect((await updateTable(participant, tableId, { name: "勝手に" })).status).toBe(403)
    expect((await updateTable(owner, tableId, { eventDate: "2026-02-31" })).status).toBe(400)
    const changed = await updateTable(owner, tableId, {
      name: "  忘年会  ",
      eventDate: "2026-12-18",
    })
    expect(await changed.json()).toMatchObject({ name: "忘年会", event_date: "2026-12-18" })
    expect(await (await getTable(participant, tableId)).json()).toMatchObject({
      name: "忘年会",
      event_date: "2026-12-18",
    })
  })
  it("archives for the organizer only, hides the bill from members and brings it back", async () => {
    expect((await setArchived(participant, tableId, true)).status).toBe(403)
    state.userId = guest
    expect((await archiveRoute(apiRequest("POST", { tableId, archive: true }))).status).toBe(403)
    state.userId = owner
    expect((await archiveRoute(apiRequest("POST", { tableId, archive: true }))).status).toBe(200)
    expect((await getTable(participant, tableId)).status).toBe(403)
    expect(await getRecordForMember(participant, tableId)).toBeNull()
    expect(await getRecordForMember(owner, tableId)).not.toBeNull()
    expect((await updateTable(owner, tableId, { name: "変更不可" })).status).toBe(403)
    expect((await setArchived(owner, tableId, false)).status).toBe(200)
    expect((await getTable(participant, tableId)).status).toBe(200)
  })
})

describe("taxi split saved to a bill", () => {
  const total = (amount: number, people: number) =>
    taxiSaveSchema.parse({
      tableId,
      vehicleType: "taxi",
      mode: "total",
      settings: { baseKm: 1, basePrice: 500, perKmPrice: 300, pickupFee: 0 },
      input: { totalAmount: String(amount), totalPersonCount: people },
    })
  it("saves without a revision check from the connector and returns the latest record", async () => {
    expect((await (await getTaxiRecord(guest, tableId)).json()).data).toBeNull()
    expect((await saveTaxiRecord(guest, total(4000, 4))).status).toBe(200)
    expect((await saveTaxiRecord(participant, total(4800, 3))).status).toBe(200)
    const latest = (await (await getTaxiRecord(owner, tableId)).json()).data as {
      result: { totalFare: number; perPerson: number }
      vehicleType: string
    }
    expect(latest).toMatchObject({
      vehicleType: "taxi",
      result: { totalFare: 4800, perPerson: 1600 },
    })
    expect((await saveTaxiRecord(outsider, total(1000, 2))).status).toBe(403)
    expect((await getTaxiRecord(outsider, tableId)).status).toBe(403)
  })
  it("recalculates a saved record from its input so the page and the connector agree", async () => {
    const stops = [
      { id: "1", name: "", distanceKm: 2, dropCount: 2 },
      { id: "2", name: "", distanceKm: 2, dropCount: 5 },
    ]
    const body = taxiSaveSchema.parse({
      ...total(3200, 7),
      mode: "segments",
      input: { segmentMeterFare: "3200", segments: stops },
    })
    type Saved = {
      id: string
      result: { passengers: { amount: number; extraYenCount: number; totalAmount: number }[] }
    }
    const saved = (await (await saveTaxiRecord(owner, body)).json()).data as Saved
    const read = async () =>
      ((await (await getTaxiRecord(guest, tableId)).json()).data as Saved).result
    // 7人の端数は等しいので、先に降りる2人から1円ずつ配る。以前は後から降りる4人に配っていた。
    expect(saved.result.passengers).toMatchObject([
      { amount: 229, extraYenCount: 0, totalAmount: 458 },
      { amount: 548, extraYenCount: 2, totalAmount: 2742 },
    ])
    const [first, second] = saved.result.passengers
    const before = {
      ...saved.result,
      passengers: [
        { ...first, amount: 228, totalAmount: 456 },
        { ...second, extraYenCount: 4, totalAmount: 2744 },
      ],
    }
    const change = (values: object) =>
      database.update(schema.taxiRecords).set(values).where(eq(schema.taxiRecords.id, saved.id))
    await change({ result: before })
    expect(await read()).toEqual(saved.result)
    // 入力から計算できない記録は、保存した結果をそのまま返す。
    await change({ input: null })
    expect(await read()).toEqual(before)
  })
  it("keeps the revision check for the page", async () => {
    const body = {
      tableId,
      vehicleType: "taxi",
      mode: "total",
      settings: { baseKm: 1, basePrice: 500, perKmPrice: 300, pickupFee: 0 },
      input: { totalAmount: "3000", totalPersonCount: 3 },
    }
    const first = await saveTaxi(apiRequest("POST", { ...body, baseRevision: null }))
    expect(first.status).toBe(200)
    expect((await saveTaxi(apiRequest("POST", { ...body, baseRevision: null }))).status).toBe(409)
    const saved = (await first.json()).data as { id: string }
    expect((await saveTaxi(apiRequest("POST", { ...body, baseRevision: saved.id }))).status).toBe(
      200,
    )
    expect((await saveTaxi(apiRequest("POST", body))).status).toBe(400)
    expect(
      (await getTaxi(apiRequest("GET", undefined, `/taxi-records?tableId=${tableId}`))).status,
    ).toBe(200)
  })
})

describe("export", () => {
  it("builds the per-item totals and the text for a member of the bill only", async () => {
    await order([ownerMember], "生ビール", 580, 2)
    await order([otherMember], "生ビール", 580)
    await order([ownerMember, otherMember, guestMember], "からあげ", 800, 3)
    expect(await getRecordForMember(outsider, tableId)).toBeNull()
    const record = (await getRecordForMember(guest, tableId))!
    expect(record.items).toEqual([
      { itemName: "生ビール", unitPrice: 580, quantity: 3, amount: 1740 },
      { itemName: "からあげ", unitPrice: 800, quantity: 3, amount: 2400 },
    ])
    expect(record.members.map(m => [m.name, m.orderSubtotal])).toEqual([
      ["幹事", 1960],
      ["参加者", 1380],
      ["ゲスト", 800],
      ["名前だけ", 0],
    ])
    const text = formatBillExport(record)
    expect(text).toMatch(/合計 +4,140円/)
    expect(text).toMatch(/からあげ（3人でシェア） +1 +800円/)
    expect(text).toMatch(/からあげ +800円 +3 +2,400円/)
    for (const secret of [owner, guest, tableId, ownerMember]) expect(text).not.toContain(secret)
  })
  it("shows no unit price for a shared dish whose total was changed by hand", async () => {
    const rows = await order([ownerMember, otherMember], "刺身", 1000)
    const expected = rows.map(row => ({ id: row.id, updatedAt: iso(row.updatedAt) }))
    expect(
      (
        await patchShared(
          apiRequest("PATCH", {
            tableId,
            sharedGroupId: rows[0].sharedGroupId,
            expected,
            itemName: "刺身",
            totalAmount: 1234,
          }),
        )
      ).status,
    ).toBe(200)
    expect((await getRecordForMember(owner, tableId))!.items).toEqual([
      { itemName: "刺身", unitPrice: null, quantity: 1, amount: 1234 },
    ])
  })
})
