import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import type { PGlite } from "@electric-sql/pglite"
import { eq } from "drizzle-orm"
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

import { POST as settle, GET as getPayments } from "@/app/api/payments/route"
import { removeMember } from "@/lib/services/members"
import { setPaymentPaid } from "@/lib/services/settlement"
import { setRecordSharing } from "@/lib/services/tables"
import { getRecordByToken } from "@/lib/services/record"

let pg: PGlite
let database: TestDatabase
let owner: string, tableId: string
let a: string, b: string, c: string, d: string

const body = (extra: Record<string, unknown> = {}) => ({
  tableId,
  payerId: a,
  splitMode: "equal",
  memberWeights: {},
  exemptMemberId: null,
  funAdjustment: { type: "none" },
  ...extra,
})
const rows = async () =>
  (await database.select().from(schema.payments).where(eq(schema.payments.tableId, tableId))).map(
    p => ({
      from: p.fromMemberId,
      to: p.toMemberId,
      amount: p.amount,
      isPaid: p.isPaid,
      id: p.id,
      paidAt: p.paidAt,
    }),
  )
const pairs = async () =>
  (await rows())
    .map(
      r =>
        `${r.from === c ? "c" : r.from === d ? "d" : r.from === b ? "b" : "a"}>${r.to === a ? "a" : "b"}:${r.amount}`,
    )
    .sort()

beforeAll(async () => {
  ;({ pg, database } = await createTestDatabase())
  state.db = database
}, 30000)
afterAll(async () => {
  await pg?.close()
})
beforeEach(async () => {
  owner = randomUUID()
  tableId = randomUUID()
  a = randomUUID()
  b = randomUUID()
  c = randomUUID()
  d = randomUUID()
  await database.insert(schema.users).values({ id: owner, nickname: "幹事" })
  await database.insert(schema.tables).values({
    id: tableId,
    ownerUserId: owner,
    name: "二人で払った会",
    eventDate: new Date("2026-11-27"),
    inviteToken: randomUUID(),
    billingSettings: DEFAULT_BILLING,
  })
  // 参加順を固定する（送金の組み合わせは、同額のとき参加順で決まる）。
  const at = (minute: number) => new Date(Date.UTC(2026, 10, 27, 10, minute))
  await database.insert(schema.tableMembers).values([
    { id: a, tableId, userId: owner, displayName: "A", isMaster: true, joinedAt: at(0) },
    { id: b, tableId, displayName: "B", isGuest: true, addedByUserId: owner, joinedAt: at(1) },
    { id: c, tableId, displayName: "C", isGuest: true, addedByUserId: owner, joinedAt: at(2) },
    { id: d, tableId, displayName: "D", isGuest: true, addedByUserId: owner, joinedAt: at(3) },
  ])
  await database.insert(schema.orders).values({
    tableId,
    memberId: a,
    itemName: "コース",
    unitPrice: 20000,
    quantity: 1,
    lineTotal: 20000,
    createdByUserId: owner,
  })
  state.userId = owner
})

describe("several people paid the restaurant", () => {
  it("keeps today's result when one person paid everything", async () => {
    expect((await settle(apiRequest("POST", body()))).status).toBe(200)
    expect(await pairs()).toEqual(["b>a:5000", "c>a:5000", "d>a:5000"])
    const explicit = await settle(
      apiRequest("POST", body({ payers: [{ memberId: a, amount: 20000 }] })),
    )
    expect(explicit.status).toBe(200)
    expect(await pairs()).toEqual(["b>a:5000", "c>a:5000", "d>a:5000"])
  })
  it("nets each member's share against what they paid", async () => {
    const response = await settle(
      apiRequest(
        "POST",
        body({
          payers: [
            { memberId: b, amount: 8000 },
            { memberId: a, amount: 12000 },
          ],
        }),
      ),
    )
    expect(response.status).toBe(200)
    const saved = await response.json()
    expect(saved.payerId).toBe(a)
    expect(saved.payers).toEqual([
      { memberId: a, amount: 12000 },
      { memberId: b, amount: 8000 },
    ])
    expect(await pairs()).toEqual(["c>a:5000", "d>a:2000", "d>b:3000"])
    const current = await (
      await getPayments(apiRequest("GET", undefined, `?tableId=${tableId}`))
    ).json()
    expect(current.memberAmounts).toEqual({ [a]: 5000, [b]: 5000, [c]: 5000, [d]: 5000 })
    expect(current.payers.map((p: { name: string; amount: number }) => [p.name, p.amount])).toEqual(
      [
        ["A", 12000],
        ["B", 8000],
      ],
    )
    expect(current.needsRecalculation).toBe(false)
  })
  it("rejects amounts that do not add up to the bill, and unknown payers", async () => {
    const short = await settle(
      apiRequest(
        "POST",
        body({
          payers: [
            { memberId: a, amount: 12000 },
            { memberId: b, amount: 7000 },
          ],
        }),
      ),
    )
    expect(short.status).toBe(400)
    expect((await short.json()).code).toBe("payers_total_mismatch")
    expect(
      (
        await settle(
          apiRequest(
            "POST",
            body({
              payers: [
                { memberId: a, amount: 12000 },
                { memberId: randomUUID(), amount: 8000 },
              ],
            }),
          ),
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await settle(
          apiRequest(
            "POST",
            body({
              payers: [
                { memberId: a, amount: 10000 },
                { memberId: a, amount: 10000 },
              ],
            }),
          ),
        )
      ).status,
    ).toBe(400)
    expect(await rows()).toHaveLength(0)
  })
  it("settles a free bill when every payer paid 0 yen, but not a bill nobody paid", async () => {
    const nobody = [
      { memberId: b, amount: 0 },
      { memberId: a, amount: 0 },
    ]
    const unpaid = await settle(apiRequest("POST", body({ payers: nobody })))
    expect(unpaid.status).toBe(400)
    expect((await unpaid.json()).code).toBe("payers_total_mismatch")
    await database
      .update(schema.orders)
      .set({ unitPrice: 0, lineTotal: 0 })
      .where(eq(schema.orders.tableId, tableId))
    const free = await settle(apiRequest("POST", body({ payers: nobody })))
    expect(free.status).toBe(200)
    expect(await free.json()).toMatchObject({
      payerId: a,
      totalAmount: 0,
      memberAmounts: { [a]: 0, [b]: 0, [c]: 0, [d]: 0 },
    })
    expect(await rows()).toHaveLength(0)
  })
  it("keeps paid transfers and refuses a change that would alter them", async () => {
    const payers = [
      { memberId: a, amount: 12000 },
      { memberId: b, amount: 8000 },
    ]
    expect((await settle(apiRequest("POST", body({ payers })))).status).toBe(200)
    const before = (await rows()).find(r => r.from === d && r.to === b)!
    expect((await setPaymentPaid(owner, before.id, true)).status).toBe(200)
    expect((await settle(apiRequest("POST", body({ payers })))).status).toBe(200)
    const after = (await rows()).find(r => r.from === d && r.to === b)!
    expect(after).toMatchObject({ id: before.id, amount: 3000, isPaid: true })
    expect(after.paidAt).not.toBeNull()
    // B の払った額を変えると、支払い済みの D → B の額が変わるので確定できない。
    const changed = await settle(
      apiRequest(
        "POST",
        body({
          payers: [
            { memberId: a, amount: 13000 },
            { memberId: b, amount: 7000 },
          ],
        }),
      ),
    )
    expect(changed.status).toBe(409)
    expect(await pairs()).toEqual(["c>a:5000", "d>a:2000", "d>b:3000"])
  })
  it("rejects an old payment button after an unpaid transfer changes amount", async () => {
    const split = (amount: number) =>
      settle(
        apiRequest(
          "POST",
          body({
            payers: [
              { memberId: a, amount },
              { memberId: b, amount: 20000 - amount },
            ],
          }),
        ),
      )
    expect((await split(12000)).status).toBe(200)
    const before = await rows()
    const prior = before.find(r => r.from === d && r.to === a)!
    expect(prior.amount).toBe(2000)
    expect((await split(13000)).status).toBe(200)
    const stale = await setPaymentPaid(owner, prior.id, true)
    expect(stale.status).toBe(404)
    const after = await rows()
    expect(after.find(r => r.from === d && r.to === a)).toMatchObject({
      amount: 3000,
      isPaid: false,
      paidAt: null,
    })
    // A different member's unchanged 5,000 yen transfer still has the same ID.
    expect(after.find(r => r.from === c)).toEqual(before.find(r => r.from === c))
  })
  it("keeps transfer rows in member order after checking the first payment", async () => {
    expect((await settle(apiRequest("POST", body()))).status).toBe(200)
    const token = (await (await setRecordSharing(owner, tableId, true)).json()).record_token
    const first = (await rows()).find(r => r.from === b)!
    expect((await setPaymentPaid(owner, first.id, true)).status).toBe(200)
    const current = await (
      await getPayments(apiRequest("GET", undefined, `?tableId=${tableId}`))
    ).json()
    expect(current.data.map((p: { fromName: string }) => p.fromName)).toEqual(["B", "C", "D"])
    const record = await getRecordByToken(token)
    expect(record?.transfers.map(p => p.from)).toEqual(["B", "C", "D"])
  })
  it("does not let a person who paid the restaurant be removed", async () => {
    // B は店に 5,000 円払い、負担も 5,000 円なので送金の行が無い。それでも外せない。
    expect(
      (
        await settle(
          apiRequest(
            "POST",
            body({
              payers: [
                { memberId: a, amount: 15000 },
                { memberId: b, amount: 5000 },
              ],
            }),
          ),
        )
      ).status,
    ).toBe(200)
    expect((await rows()).some(r => r.from === b || r.to === b)).toBe(false)
    const refused = await removeMember(owner, b)
    expect(refused.status).toBe(409)
    expect((await refused.json()).code).toBe("member_has_payments")
  })
  it("shows payers and transfers on the record page data", async () => {
    expect(
      (
        await settle(
          apiRequest(
            "POST",
            body({
              payers: [
                { memberId: a, amount: 12000 },
                { memberId: b, amount: 8000 },
              ],
            }),
          ),
        )
      ).status,
    ).toBe(200)
    const token = (await (await setRecordSharing(owner, tableId, true)).json())
      .record_token as string
    const first = (await rows()).find(r => r.from === d && r.to === a)!
    expect((await setPaymentPaid(owner, first.id, true)).status).toBe(200)
    const record = (await getRecordByToken(token))!
    expect(record.payers).toEqual([
      { name: "A", amount: 12000 },
      { name: "B", amount: 8000 },
    ])
    expect(record.transfers.map(t => `${t.from}>${t.to}:${t.amount}:${t.isPaid}`).sort()).toEqual([
      "C>A:5000:false",
      "D>A:2000:true",
      "D>B:3000:false",
    ])
    const byName = Object.fromEntries(record.members.map(m => [m.name, m]))
    expect(byName.A).toMatchObject({ isPayer: true, amount: 5000, paid: null })
    expect(byName.B).toMatchObject({ isPayer: true, amount: 5000, paid: null })
    expect(byName.C).toMatchObject({ isPayer: false, paid: false })
    // D は2件のうち1件だけ送ったので、まだ「済み」ではない。
    expect(byName.D).toMatchObject({ isPayer: false, paid: false })
  })
})
