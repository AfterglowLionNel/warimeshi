import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { readFile } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import { PGlite } from "@electric-sql/pglite"
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite"
import { and, eq } from "drizzle-orm"
import * as schema from "@/lib/db/schema"
import { DEFAULT_BILLING } from "@/lib/utils/billing"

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

import { POST as joinTable, DELETE as removeMember } from "@/app/api/table-members/route"
import { getTableSummaries } from "@/lib/services/tables"
import { POST as createTable } from "@/app/api/tables/route"
import { PATCH as updateTable } from "@/app/api/tables/[id]/route"
import {
  GET as getMenu,
  POST as saveMenu,
  PATCH as editMenu,
  DELETE as deleteMenu,
} from "@/app/api/tables/[id]/menu/route"
import { POST as addOrders, PATCH as editShared } from "@/app/api/orders/route"
import { POST as settle, GET as getPayments } from "@/app/api/payments/route"
import { PATCH as markPaid } from "@/app/api/payments/[id]/route"

let pg: PGlite
let database: PgliteDatabase<typeof schema>
let owner: string,
  participant: string,
  outsider: string,
  tableId: string,
  ownerMember: string,
  otherMember: string
const oldPayment = randomUUID()

function request(method: string, body?: unknown, query = "") {
  return new Request(`http://localhost/api${query}`, {
    method,
    headers: { Origin: "http://localhost", "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}
const context = (id = tableId) => ({ params: Promise.resolve({ id }) })
async function menuItem(price = 500) {
  const response = await saveMenu(
    request("POST", {
      requestId: randomUUID(),
      billingVersion: 0,
      items: [{ name: "ビール", unitPrice: price }],
    }),
    context(),
  )
  expect(response.status).toBe(200)
  const data = await (await getMenu(request("GET"), context())).json()
  return data.items[0] as { id: string; name: string; unitPrice: number; version: number }
}

beforeAll(async () => {
  pg = new PGlite()
  for (const migration of [
    "0000_add_guest_and_lock_fields",
    "0001_neat_the_spike",
    "0002_lush_rattler",
    "0003_remediation_integrity",
  ]) {
    await pg.exec(
      "BEGIN;\n" + (await readFile(`lib/db/migrations/${migration}.sql`, "utf8")) + "\nCOMMIT;",
    )
  }
  // A real pre-migration paid record: the additive migration must preserve it.
  const uid = randomUUID(),
    tid = randomUUID(),
    first = randomUUID(),
    second = randomUUID()
  await pg.query("insert into users(id,nickname) values($1,'移行前')", [uid])
  await pg.query(
    "insert into tables(id,owner_user_id,name,event_date,invite_token) values($1,$2,'旧会計','2026-09-01',$3)",
    [tid, uid, randomUUID()],
  )
  await pg.query(
    "insert into table_members(id,table_id,display_name) values($1,$3,'一人目'),($2,$3,'二人目')",
    [first, second, tid],
  )
  await pg.query(
    "insert into payments(id,table_id,from_member_id,to_member_id,amount,is_paid,paid_at,split_mode) values($1,$2,$3,$4,1600,true,'2026-09-01T12:00:00Z','equal')",
    [oldPayment, tid, second, first],
  )
  await pg.exec(
    "BEGIN;\n" + (await readFile("lib/db/migrations/0004_menu_billing.sql", "utf8")) + "\nCOMMIT;",
  )
  await pg.exec(
    "BEGIN;\n" + (await readFile("lib/db/migrations/0005_money_checks.sql", "utf8")) + "\nCOMMIT;",
  )
  // 以降のマイグレーションは列と表の追加だけ。現在のスキーマで読み書きできるように当てる。
  for (const migration of [
    "0006_mcp_oauth",
    "0007_menu_category_record",
    "0008_payments_from_to_unique",
  ]) {
    await pg.exec(
      "BEGIN;\n" + (await readFile(`lib/db/migrations/${migration}.sql`, "utf8")) + "\nCOMMIT;",
    )
  }
  database = drizzle(pg, { schema })
  state.db = database
}, 30000)

beforeEach(async () => {
  owner = randomUUID()
  participant = randomUUID()
  outsider = randomUUID()
  tableId = randomUUID()
  ownerMember = randomUUID()
  otherMember = randomUUID()
  await database.insert(schema.users).values([
    { id: owner, nickname: "幹事", isGuestUser: true },
    { id: participant, nickname: "参加者", isGuestUser: true },
    { id: outsider, nickname: "部外者" },
  ])
  await database.insert(schema.tables).values({
    id: tableId,
    ownerUserId: owner,
    name: "検証",
    eventDate: new Date("2026-09-27"),
    inviteToken: randomUUID(),
    billingSettings: DEFAULT_BILLING,
  })
  await database.insert(schema.tableMembers).values([
    { id: ownerMember, tableId, userId: owner, displayName: "幹事", isMaster: true },
    { id: otherMember, tableId, userId: participant, displayName: "参加者" },
  ])
  state.userId = owner
})

it("only resumes the latest table still accepting people and keeps closed tables in the group list", async () => {
  const earlier = randomUUID()
  const past = new Date(Date.now() - 60_000)
  const future = new Date(Date.now() + 60_000)
  await database.insert(schema.tables).values({
    id: earlier,
    ownerUserId: owner,
    name: "受付中",
    eventDate: new Date("2026-09-26"),
    inviteToken: randomUUID(),
    autoLockAt: future,
    inviteTokenExpiresAt: future,
  })
  await database.insert(schema.tableMembers).values({
    id: randomUUID(),
    tableId: earlier,
    userId: owner,
    displayName: "幹事",
    isMaster: true,
  })
  const home = async (id: string) => (await getTableSummaries(id, true)).map(t => t.id)
  const change = (patch: Partial<typeof schema.tables.$inferInsert>) =>
    database.update(schema.tables).set(patch).where(eq(schema.tables.id, tableId))
  await change({ autoLockAt: future, inviteTokenExpiresAt: future })
  expect(await home(owner)).toEqual([tableId])
  expect(await home(outsider)).toEqual([])
  for (const closed of [
    { autoLockAt: past },
    { isLocked: true },
    { inviteTokenExpiresAt: past },
    { isArchived: true },
  ]) {
    await change({
      autoLockAt: future,
      inviteTokenExpiresAt: future,
      isArchived: false,
      isLocked: false,
      ...closed,
    })
    expect(await home(owner)).toEqual([earlier])
    expect(await home(participant)).toEqual([])
    expect((await getTableSummaries(owner)).map(t => t.id)).toEqual([tableId, earlier])
  }
  await change({ isArchived: false, autoLockAt: null, inviteTokenExpiresAt: future })
  expect(await home(owner)).toEqual([tableId])
  expect(await home(participant)).toEqual([tableId])
})
afterAll(async () => {
  await pg?.close()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("menu and billing routes on isolated Postgres", () => {
  it("restores the migrated database with unchanged menu prices and paid history", async () => {
    const item = await menuItem(777)
    const restored = new PGlite({ loadDataDir: await pg.dumpDataDir() })
    try {
      const menu = await restored.query<{ unit_price: number; version: number }>(
        "select unit_price, version from menu_items where id = $1",
        [item.id],
      )
      expect(menu.rows[0]).toEqual({ unit_price: 777, version: 1 })
      const paid = await restored.query<{ amount: number; is_paid: boolean; paid_at: Date }>(
        "select amount, is_paid, paid_at from payments where id = $1",
        [oldPayment],
      )
      expect(paid.rows[0]).toEqual({
        amount: 1600,
        is_paid: true,
        paid_at: new Date("2026-09-01T12:00:00Z"),
      })
    } finally {
      await restored.close()
    }
  }, 15000)
  it("preserves existing paid IDs, amounts and timestamps during migration", async () => {
    const [payment] = await database
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.id, oldPayment))
    expect(payment).toMatchObject({
      id: oldPayment,
      amount: 1600,
      isPaid: true,
      paidAt: new Date("2026-09-01T12:00:00Z"),
    })
    const [table] = await database
      .select()
      .from(schema.tables)
      .where(eq(schema.tables.id, payment.tableId))
    expect(table.billingSettings).toBeNull()
    expect(table.billingVersion).toBe(0)
  })
  it("makes table creation idempotent and detects changed retry payloads", async () => {
    const payload = {
      requestId: randomUUID(),
      tableName: "新会計",
      eventDate: "2026-09-27",
      displayName: "幹事",
      billingSettings: {
        ...DEFAULT_BILLING,
        taxMode: "excluded",
        chargeUnitPrice: 300,
        coverUnitPrice: 300,
      },
    }
    const a = await createTable(request("POST", payload))
    const b = await createTable(request("POST", payload))
    expect(a.status).toBe(200)
    expect(b.status).toBe(200)
    expect((await a.json()).inviteToken).toBe((await b.json()).inviteToken)
    expect((await createTable(request("POST", { ...payload, tableName: "変更" }))).status).toBe(409)
  })
  it("lets a participating guest import and edit, but rejects outsiders", async () => {
    state.userId = participant
    const item = await menuItem()
    expect(
      (
        await editMenu(
          request("PATCH", { ...item, name: "生ビール", billingVersion: 0 }),
          context(),
        )
      ).status,
    ).toBe(200)
    state.userId = outsider
    expect((await getMenu(request("GET"), context())).status).toBe(403)
    expect(
      (await deleteMenu(request("DELETE", { id: item.id, version: 2 }), context())).status,
    ).toBe(403)
    state.userId = null
    expect((await getMenu(request("GET"), context())).status).toBe(401)
  })
  it("does not duplicate menu imports and rejects stale edits", async () => {
    const payload = {
      requestId: randomUUID(),
      billingVersion: 0,
      items: [{ name: "枝豆", unitPrice: 333 }],
    }
    expect((await saveMenu(request("POST", payload), context())).status).toBe(200)
    expect((await saveMenu(request("POST", payload), context())).status).toBe(200)
    const list = await database
      .select()
      .from(schema.menuItems)
      .where(eq(schema.menuItems.tableId, tableId))
    expect(list).toHaveLength(1)
    const body = { id: list[0].id, version: 1, name: "枝豆", unitPrice: 350, billingVersion: 0 }
    expect((await editMenu(request("PATCH", body), context())).status).toBe(200)
    expect((await editMenu(request("PATCH", body), context())).status).toBe(409)
  })
  it("uses the saved menu price and preserves independent per-person quantities", async () => {
    const item = await menuItem()
    const base = {
      table_id: tableId,
      menu_item_id: item.id,
      menu_version: 1,
      billing_version: 0,
      item_name: "偽名",
      unit_price: 1,
    }
    const payload = {
      requestId: randomUUID(),
      orders: [
        { ...base, member_id: ownerMember, quantity: 3 },
        { ...base, member_id: otherMember, quantity: 2 },
      ],
    }
    const response = await addOrders(request("POST", payload))
    expect(response.status).toBe(200)
    const saved = (await response.json()).data
    expect(saved.map((o: { quantity: number }) => o.quantity)).toEqual([3, 2])
    expect(saved.map((o: { lineTotal: number }) => o.lineTotal)).toEqual([1500, 1000])
    expect(saved[0].itemName).toBe("ビール")
    expect((await addOrders(request("POST", payload))).status).toBe(200)
    expect(
      await database.select().from(schema.orders).where(eq(schema.orders.tableId, tableId)),
    ).toHaveLength(2)
    await editMenu(
      request("PATCH", { ...item, name: "値上げ", unitPrice: 800, billingVersion: 0 }),
      context(),
    )
    expect((await addOrders(request("POST", { ...payload, requestId: randomUUID() }))).status).toBe(
      409,
    )
    const [unchanged] = await database
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, saved[0].id))
    expect(unchanged.unitPrice).toBe(500)
  })
  it("preserves source quantity and allocates shared dish remainders exactly", async () => {
    const item = await menuItem(333)
    const payload = {
      requestId: randomUUID(),
      orders: [
        {
          table_id: tableId,
          menu_item_id: item.id,
          menu_version: 1,
          billing_version: 0,
          member_id: ownerMember,
          member_ids: [ownerMember, otherMember],
          unit_price: 333,
          quantity: 3,
        },
      ],
    }
    const response = await addOrders(request("POST", payload))
    expect(response.status).toBe(200)
    const data = (await response.json()).data
    expect(data.map((row: { lineTotal: number }) => row.lineTotal)).toEqual([500, 499])
    expect(data[0]).toMatchObject({ sourceQuantity: 3, sourceUnitPrice: 333, quantity: 1 })
    const edit = {
      tableId,
      sharedGroupId: data[0].sharedGroupId,
      expected: data.map((o: { id: string; updatedAt: string }) => ({
        id: o.id,
        updatedAt: o.updatedAt,
      })),
      itemName: "シェア",
      totalAmount: 1332,
      sourceUnitPrice: 333,
      sourceQuantity: 4,
    }
    expect((await editShared(request("PATCH", edit))).status).toBe(200)
    expect((await editShared(request("PATCH", edit))).status).toBe(409)
  })
  it("rejects other-table members and deleted menu items", async () => {
    const item = await menuItem()
    const body = {
      requestId: randomUUID(),
      orders: [
        {
          table_id: tableId,
          menu_item_id: item.id,
          menu_version: 1,
          billing_version: 0,
          member_id: String(randomUUID()),
          unit_price: 500,
          quantity: 1,
        },
      ],
    }
    expect((await addOrders(request("POST", body))).status).toBe(400)
    expect(
      (await deleteMenu(request("DELETE", { id: item.id, version: 1 }), context())).status,
    ).toBe(200)
    body.orders[0].member_id = ownerMember
    expect((await addOrders(request("POST", body))).status).toBe(409)
  })
  it("includes tax and cover in weighted settlement, preserves paid history, and blocks changing paid billing", async () => {
    const settings = {
      ...DEFAULT_BILLING,
      taxMode: "excluded" as const,
      chargeUnitPrice: 300,
      coverUnitPrice: 300,
    }
    expect(
      (
        await updateTable(
          request("PATCH", { billingSettings: settings, expectedBillingVersion: 0 }),
          context(),
        )
      ).status,
    ).toBe(200)
    expect(
      (
        await addOrders(
          request("POST", {
            requestId: randomUUID(),
            orders: [{ table_id: tableId, member_id: ownerMember, unit_price: 1000, quantity: 1 }],
          }),
        )
      ).status,
    ).toBe(200)
    const payload = {
      tableId,
      payerId: ownerMember,
      splitMode: "weighted",
      memberWeights: { [ownerMember]: "less", [otherMember]: "more" },
    }
    const response = await settle(request("POST", payload))
    expect(response.status).toBe(200)
    const saved = await response.json()
    expect(saved.totalAmount).toBe(2420)
    expect(saved.memberAmounts).toEqual({ [ownerMember]: 935, [otherMember]: 1485 })
    const paymentId = saved.data[0].id
    expect((await markPaid(request("PATCH", { isPaid: true }), context(paymentId))).status).toBe(
      200,
    )
    const [paid] = await database
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.id, paymentId))
    expect((await settle(request("POST", payload))).status).toBe(200)
    const [after] = await database
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.id, paymentId))
    expect(after.paidAt).toEqual(paid.paidAt)
    expect(after.isPaid).toBe(true)
    expect(
      (
        await updateTable(
          request("PATCH", {
            billingSettings: { ...settings, chargeUnitPrice: 100 },
            expectedBillingVersion: 1,
          }),
          context(),
        )
      ).status,
    ).toBe(409)
    const read = await (await getPayments(request("GET", undefined, `?tableId=${tableId}`))).json()
    expect(read.needsRecalculation).toBe(false)
  })
  it("invalidates a saved settlement when billing changes and allows cover-only settlement", async () => {
    expect(
      (
        await updateTable(
          request("PATCH", {
            billingSettings: { ...DEFAULT_BILLING, chargeUnitPrice: 0, coverUnitPrice: 333 },
            expectedBillingVersion: 0,
          }),
          context(),
        )
      ).status,
    ).toBe(200)
    const response = await settle(
      request("POST", { tableId, payerId: ownerMember, splitMode: "equal" }),
    )
    expect(response.status).toBe(200)
    expect((await response.json()).totalAmount).toBe(666)
    expect(
      (
        await updateTable(
          request("PATCH", {
            billingSettings: { ...DEFAULT_BILLING, chargeUnitPrice: 200, coverUnitPrice: 333 },
            expectedBillingVersion: 1,
          }),
          context(),
        )
      ).status,
    ).toBe(200)
    const read = await (await getPayments(request("GET", undefined, `?tableId=${tableId}`))).json()
    expect(read.needsRecalculation).toBe(true)
    expect(read.totalAmount).toBe(666)
    expect(read.bill.totalAmount).toBe(666)
  })
  it("applies both fees to a late join, a retry, and a named participant without inserting fake orders", async () => {
    const billingSettings = { ...DEFAULT_BILLING, coverUnitPrice: 300, chargeUnitPrice: 200 }
    const patch = (version: number, size: number) =>
      updateTable(
        request("PATCH", {
          billingSettings,
          expectedBillingVersion: version,
          expectedBill: { orderSubtotal: 0, memberCount: size },
        }),
        context(),
      )
    expect((await patch(0, 2)).status).toBe(200)
    const saved = await (
      await settle(request("POST", { tableId, payerId: ownerMember, splitMode: "equal" }))
    ).json()
    expect(saved.totalAmount).toBe(1000)
    const [table] = await database.select().from(schema.tables).where(eq(schema.tables.id, tableId))
    state.userId = outsider
    for (let n = 0; n < 2; n++)
      expect(
        (
          await joinTable(
            request("POST", { tableId, displayName: "途中参加", inviteToken: table.inviteToken }),
          )
        ).status,
      ).toBe(200)
    state.userId = owner
    expect((await patch(1, 2)).status).toBe(409)
    expect((await getTableSummaries(owner))[0]).toMatchObject({
      member_count: 3,
      total_amount: 1500,
      order_count: 0,
    })
    const savedView = await (
      await getPayments(request("GET", undefined, `?tableId=${tableId}`))
    ).json()
    expect(savedView).toMatchObject({ totalAmount: 1000, needsRecalculation: true })
    const guest = await (
      await joinTable(request("POST", { tableId, displayName: "同席者", isGuest: true }))
    ).json()
    expect((await getTableSummaries(owner))[0]).toMatchObject({
      member_count: 4,
      total_amount: 2000,
      order_count: 0,
    })
    expect(
      (await removeMember(request("DELETE", undefined, `?memberId=${guest.memberId}`))).status,
    ).toBe(200)
    const next = await (
      await settle(request("POST", { tableId, payerId: ownerMember, splitMode: "equal" }))
    ).json()
    expect(next.totalAmount).toBe(1500)
    expect(Object.values(next.memberAmounts)).toEqual([500, 500, 500])
  })
  it("settles a table charge by itself and rejects client-supplied counts", async () => {
    const billingSettings = { ...DEFAULT_BILLING, chargeUnitPrice: 250 }
    expect(
      (
        await updateTable(
          request("PATCH", {
            billingSettings: { ...billingSettings, coverCount: 5 },
            expectedBillingVersion: 0,
          }),
          context(),
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await updateTable(
          request("PATCH", { billingSettings, expectedBillingVersion: 0 }),
          context(),
        )
      ).status,
    ).toBe(200)
    const saved = await (
      await settle(request("POST", { tableId, payerId: ownerMember, splitMode: "equal" }))
    ).json()
    expect(saved.totalAmount).toBe(500)
    expect(saved.memberAmounts).toEqual({ [ownerMember]: 250, [otherMember]: 250 })
  })
  it("restricts billing settings to the owner and all mutations after archive", async () => {
    state.userId = participant
    expect(
      (
        await updateTable(
          request("PATCH", { billingSettings: DEFAULT_BILLING, expectedBillingVersion: 0 }),
          context(),
        )
      ).status,
    ).toBe(403)
    await database
      .update(schema.tables)
      .set({ isArchived: true })
      .where(eq(schema.tables.id, tableId))
    state.userId = owner
    expect(
      (
        await saveMenu(
          request("POST", {
            requestId: randomUUID(),
            billingVersion: 0,
            items: [{ name: "料理", unitPrice: 100 }],
          }),
          context(),
        )
      ).status,
    ).toBe(403)
  })
  it("does not accept stale tax settings when saving menu items", async () => {
    await updateTable(
      request("PATCH", {
        billingSettings: { ...DEFAULT_BILLING, taxMode: "excluded" },
        expectedBillingVersion: 0,
      }),
      context(),
    )
    expect(
      (
        await saveMenu(
          request("POST", {
            requestId: randomUUID(),
            billingVersion: 0,
            items: [{ name: "料理", unitPrice: 500 }],
          }),
          context(),
        )
      ).status,
    ).toBe(409)
    expect(
      await database
        .select()
        .from(schema.menuItems)
        .where(and(eq(schema.menuItems.tableId, tableId))),
    ).toHaveLength(0)
  })
})
