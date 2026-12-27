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
import { PATCH as markPaid } from "@/app/api/payments/[id]/route"
import { removeMember } from "@/lib/services/members"

let pg: PGlite
let database: TestDatabase
let owner: string,
  participant: string,
  tableId: string,
  ownerMember: string,
  otherMember: string,
  thirdMember: string

const settleBody = () => ({
  tableId,
  payerId: ownerMember,
  splitMode: "equal",
  memberWeights: {},
  exemptMemberId: null,
  funAdjustment: { type: "none" },
})
async function addOrder(memberId: string, lineTotal: number, deleted = false) {
  const [row] = await database
    .insert(schema.orders)
    .values({
      tableId,
      memberId,
      itemName: "料理",
      unitPrice: lineTotal,
      quantity: 1,
      lineTotal,
      createdByUserId: owner,
      deletedAt: deleted ? new Date() : null,
    })
    .returning()
  return row
}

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
  tableId = randomUUID()
  ownerMember = randomUUID()
  otherMember = randomUUID()
  thirdMember = randomUUID()
  await database.insert(schema.users).values([
    { id: owner, nickname: "幹事" },
    { id: participant, nickname: "参加者" },
  ])
  await database.insert(schema.tables).values({
    id: tableId,
    ownerUserId: owner,
    name: "検証",
    eventDate: new Date("2026-11-27"),
    inviteToken: randomUUID(),
    billingSettings: DEFAULT_BILLING,
  })
  await database.insert(schema.tableMembers).values([
    { id: ownerMember, tableId, userId: owner, displayName: "幹事", isMaster: true },
    { id: otherMember, tableId, userId: participant, displayName: "参加者" },
    { id: thirdMember, tableId, displayName: "来なかった人", isGuest: true, addedByUserId: owner },
  ])
  state.userId = owner
})

describe("settlement is confirmed by the organizer", () => {
  it("rejects a participant and accepts the organizer", async () => {
    await addOrder(ownerMember, 3200)
    state.userId = participant
    const refused = await settle(apiRequest("POST", settleBody()))
    expect(refused.status).toBe(403)
    expect((await refused.json()).code).toBe("owner_only")
    expect(
      await database.select().from(schema.payments).where(eq(schema.payments.tableId, tableId)),
    ).toHaveLength(0)
    state.userId = owner
    expect((await settle(apiRequest("POST", settleBody()))).status).toBe(200)
  })
  it("lets a participant settle a bill whose organizer account no longer exists", async () => {
    await addOrder(ownerMember, 3200)
    await database
      .update(schema.tables)
      .set({ ownerUserId: null })
      .where(eq(schema.tables.id, tableId))
    state.userId = participant
    expect((await settle(apiRequest("POST", settleBody()))).status).toBe(200)
  })
})

describe("removing a member after a settlement", () => {
  it("removes a member who only has an unpaid payment and marks the settlement stale", async () => {
    await addOrder(ownerMember, 3200)
    expect((await settle(apiRequest("POST", settleBody()))).status).toBe(200)
    expect(
      await database.select().from(schema.payments).where(eq(schema.payments.tableId, tableId)),
    ).toHaveLength(2)
    const removed = await removeMember(owner, thirdMember)
    expect(removed.status).toBe(200)
    expect((await removed.json()).settlementReset).toBe(true)
    const rest = await database
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.tableId, tableId))
    expect(rest.map(p => p.fromMemberId)).toEqual([otherMember])
    const current = await (
      await getPayments(apiRequest("GET", undefined, `?tableId=${tableId}`))
    ).json()
    expect(current.needsRecalculation).toBe(true)
  })
  it("ignores deleted orders but keeps members with active orders", async () => {
    await addOrder(thirdMember, 500, true)
    expect((await removeMember(owner, thirdMember)).status).toBe(200)
    const kept = await addOrder(otherMember, 800)
    const refused = await removeMember(owner, otherMember)
    expect(refused.status).toBe(409)
    expect((await refused.json()).code).toBe("member_has_orders")
    expect(
      await database.select().from(schema.orders).where(eq(schema.orders.id, kept.id)),
    ).toHaveLength(1)
  })
  it("keeps members with a paid record and the member who receives the money", async () => {
    await addOrder(ownerMember, 3200)
    expect((await settle(apiRequest("POST", settleBody()))).status).toBe(200)
    const [payment] = await database
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.fromMemberId, thirdMember))
    expect(
      (
        await markPaid(apiRequest("PATCH", { isPaid: true }), {
          params: Promise.resolve({ id: payment.id }),
        })
      ).status,
    ).toBe(200)
    const paid = await removeMember(owner, thirdMember)
    expect(paid.status).toBe(409)
    expect((await paid.json()).code).toBe("member_has_payments")
    // 受け取り役（会計した人）を、別の人を幹事にした会計で外そうとしても外れない。
    await database
      .update(schema.tableMembers)
      .set({ isMaster: false, userId: null, isGuest: true, addedByUserId: owner })
      .where(eq(schema.tableMembers.id, ownerMember))
    await database
      .insert(schema.tableMembers)
      .values({ tableId, userId: owner, displayName: "新しい幹事", isMaster: true })
    const payer = await removeMember(owner, ownerMember)
    expect(payer.status).toBe(409)
    expect(
      await database.select().from(schema.payments).where(eq(schema.payments.tableId, tableId)),
    ).toHaveLength(2)
  })
})
