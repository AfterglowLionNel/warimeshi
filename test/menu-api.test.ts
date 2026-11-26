import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { readFile } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import { PGlite } from "@electric-sql/pglite"
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite"
import { and, eq } from "drizzle-orm"
import * as schema from "@/lib/db/schema"
import { DEFAULT_BILLING } from "@/lib/utils/billing"
import sharp from "sharp"

const state = vi.hoisted(() => ({ db: null as unknown, userId: null as string | null }))
vi.mock("@/lib/db", () => ({ get db() { return state.db } }))
vi.mock("@/lib/auth/request-user", () => ({ requestUserId: async () => state.userId }))
vi.mock("@/lib/security/rate-limit", () => ({ clientKey: () => "test", rateLimit: async () => ({ allowed: true }), rateLimitHeaders: () => ({}) }))

import { POST as createTable } from "@/app/api/tables/route"
import { PATCH as updateTable } from "@/app/api/tables/[id]/route"
import { GET as getMenu, POST as saveMenu, PATCH as editMenu, DELETE as deleteMenu } from "@/app/api/tables/[id]/menu/route"
import { POST as addOrders, PATCH as editShared } from "@/app/api/orders/route"
import { POST as settle, GET as getPayments } from "@/app/api/payments/route"
import { PATCH as markPaid } from "@/app/api/payments/[id]/route"
import { POST as readMenu } from "@/app/api/tables/[id]/menu/read/route"

let pg: PGlite
let database: PgliteDatabase<typeof schema>
let owner: string, participant: string, outsider: string, tableId: string, ownerMember: string, otherMember: string
const oldPayment = randomUUID()

function request(method: string, body?: unknown, query = "") {
  return new Request(`http://localhost/api${query}`, { method, headers: { Origin: "http://localhost", "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
}
const context = (id = tableId) => ({ params: Promise.resolve({ id }) })
async function menuItem(price = 500) {
  const response = await saveMenu(request("POST", { requestId: randomUUID(), billingVersion: 0, items: [{ name: "ビール", unitPrice: price }] }), context())
  expect(response.status).toBe(200)
  const data = await (await getMenu(request("GET"), context())).json()
  return data.items[0] as { id: string; name: string; unitPrice: number; version: number }
}

beforeAll(async () => {
  pg = new PGlite()
  for (const migration of ["0000_add_guest_and_lock_fields", "0001_neat_the_spike", "0002_lush_rattler", "0003_remediation_integrity"]) {
    await pg.exec("BEGIN;\n" + await readFile(`lib/db/migrations/${migration}.sql`, "utf8") + "\nCOMMIT;")
  }
  // A real pre-migration paid record: the additive migration must preserve it.
  const uid = randomUUID(), tid = randomUUID(), first = randomUUID(), second = randomUUID()
  await pg.query("insert into users(id,nickname) values($1,'移行前')", [uid])
  await pg.query("insert into tables(id,owner_user_id,name,event_date,invite_token) values($1,$2,'旧会計','2026-09-01',$3)", [tid, uid, randomUUID()])
  await pg.query("insert into table_members(id,table_id,display_name) values($1,$3,'一人目'),($2,$3,'二人目')", [first, second, tid])
  await pg.query("insert into payments(id,table_id,from_member_id,to_member_id,amount,is_paid,paid_at,split_mode) values($1,$2,$3,$4,1600,true,'2026-09-01T12:00:00Z','equal')", [oldPayment, tid, second, first])
  await pg.exec("BEGIN;\n" + await readFile("lib/db/migrations/0004_menu_billing.sql", "utf8") + "\nCOMMIT;")
  await pg.exec("BEGIN;\n" + await readFile("lib/db/migrations/0005_money_checks.sql", "utf8") + "\nCOMMIT;")
  database = drizzle(pg, { schema }); state.db = database
}, 30000)

beforeEach(async () => {
  owner = randomUUID(); participant = randomUUID(); outsider = randomUUID(); tableId = randomUUID(); ownerMember = randomUUID(); otherMember = randomUUID()
  await database.insert(schema.users).values([{ id: owner, nickname: "幹事", isGuestUser: true }, { id: participant, nickname: "参加者", isGuestUser: true }, { id: outsider, nickname: "部外者" }])
  await database.insert(schema.tables).values({ id: tableId, ownerUserId: owner, name: "検証", eventDate: new Date("2026-09-27"), inviteToken: randomUUID(), billingSettings: DEFAULT_BILLING })
  await database.insert(schema.tableMembers).values([{ id: ownerMember, tableId, userId: owner, displayName: "幹事", isMaster: true }, { id: otherMember, tableId, userId: participant, displayName: "参加者" }])
  state.userId = owner
})
afterAll(async () => { await pg?.close() })
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe("menu and billing routes on isolated Postgres", () => {
  it("restores the migrated database with unchanged menu prices and paid history", async () => {
    const item = await menuItem(777)
    const restored = new PGlite({ loadDataDir: await pg.dumpDataDir() })
    try {
      const menu = await restored.query<{ unit_price: number; version: number }>("select unit_price, version from menu_items where id = $1", [item.id])
      expect(menu.rows[0]).toEqual({ unit_price: 777, version: 1 })
      const paid = await restored.query<{ amount: number; is_paid: boolean; paid_at: Date }>("select amount, is_paid, paid_at from payments where id = $1", [oldPayment])
      expect(paid.rows[0]).toEqual({ amount: 1600, is_paid: true, paid_at: new Date("2026-09-01T12:00:00Z") })
    } finally { await restored.close() }
  }, 15000)
  it("stores a completed image reading and replays it without another provider call", async () => {
    vi.stubEnv("MENU_AI_PROVIDER", "gateway"); vi.stubEnv("AI_GATEWAY_URL", "http://localhost:8787"); vi.stubEnv("AI_GATEWAY_TOKEN", "test-token")
    const fetcher = vi.fn().mockResolvedValue(Response.json({ output: JSON.stringify({ items: [{ name: "枝豆", unitPrice: 350, taxMode: "included", note: "" }] }) }))
    vi.stubGlobal("fetch", fetcher)
    const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: "white" } }).png().toBuffer()
    const payload = { requestId: randomUUID(), billingVersion: 0, images: [{ mimeType: "image/png", dataBase64: bytes.toString("base64") }] }
    const first = await readMenu(request("POST", payload), context())
    expect(first.status).toBe(200); expect((await first.json()).items[0].unitPrice).toBe(350)
    expect((await readMenu(request("POST", payload), context())).status).toBe(200)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(await database.select().from(schema.menuItems).where(eq(schema.menuItems.tableId, tableId))).toHaveLength(0)
    const [reading] = await database.select().from(schema.menuReadings).where(eq(schema.menuReadings.id, payload.requestId))
    expect(reading.status).toBe("completed"); expect(reading).not.toHaveProperty("images")
  })
  it("preserves existing paid IDs, amounts and timestamps during migration", async () => {
    const [payment] = await database.select().from(schema.payments).where(eq(schema.payments.id, oldPayment))
    expect(payment).toMatchObject({ id: oldPayment, amount: 1600, isPaid: true, paidAt: new Date("2026-09-01T12:00:00Z") })
    const [table] = await database.select().from(schema.tables).where(eq(schema.tables.id, payment.tableId))
    expect(table.billingSettings).toBeNull(); expect(table.billingVersion).toBe(0)
  })
  it("makes table creation idempotent and detects changed retry payloads", async () => {
    const payload = { requestId: randomUUID(), tableName: "新会計", eventDate: "2026-09-27", displayName: "幹事", billingSettings: { ...DEFAULT_BILLING, taxMode: "excluded", coverCount: 4, coverUnitPrice: 300 } }
    const a = await createTable(request("POST", payload)); const b = await createTable(request("POST", payload))
    expect(a.status).toBe(200); expect(b.status).toBe(200)
    expect((await a.json()).inviteToken).toBe((await b.json()).inviteToken)
    expect((await createTable(request("POST", { ...payload, tableName: "変更" }))).status).toBe(409)
  })
  it("lets a participating guest import and edit, but rejects outsiders", async () => {
    state.userId = participant
    const item = await menuItem()
    expect((await editMenu(request("PATCH", { ...item, name: "生ビール", billingVersion: 0 }), context())).status).toBe(200)
    state.userId = outsider
    expect((await getMenu(request("GET"), context())).status).toBe(403)
    expect((await deleteMenu(request("DELETE", { id: item.id, version: 2 }), context())).status).toBe(403)
    state.userId = null
    expect((await getMenu(request("GET"), context())).status).toBe(401)
  })
  it("does not duplicate menu imports and rejects stale edits", async () => {
    const payload = { requestId: randomUUID(), billingVersion: 0, items: [{ name: "枝豆", unitPrice: 333 }] }
    expect((await saveMenu(request("POST", payload), context())).status).toBe(200)
    expect((await saveMenu(request("POST", payload), context())).status).toBe(200)
    const list = await database.select().from(schema.menuItems).where(eq(schema.menuItems.tableId, tableId))
    expect(list).toHaveLength(1)
    const body = { id: list[0].id, version: 1, name: "枝豆", unitPrice: 350, billingVersion: 0 }
    expect((await editMenu(request("PATCH", body), context())).status).toBe(200)
    expect((await editMenu(request("PATCH", body), context())).status).toBe(409)
  })
  it("uses the saved menu price and preserves independent per-person quantities", async () => {
    const item = await menuItem()
    const base = { table_id: tableId, menu_item_id: item.id, menu_version: 1, billing_version: 0, item_name: "偽名", unit_price: 1 }
    const payload = { requestId: randomUUID(), orders: [{ ...base, member_id: ownerMember, quantity: 3 }, { ...base, member_id: otherMember, quantity: 2 }] }
    const response = await addOrders(request("POST", payload))
    expect(response.status).toBe(200)
    const saved = (await response.json()).data
    expect(saved.map((o: { quantity: number }) => o.quantity)).toEqual([3, 2])
    expect(saved.map((o: { lineTotal: number }) => o.lineTotal)).toEqual([1500, 1000])
    expect(saved[0].itemName).toBe("ビール")
    expect((await addOrders(request("POST", payload))).status).toBe(200)
    expect(await database.select().from(schema.orders).where(eq(schema.orders.tableId, tableId))).toHaveLength(2)
    await editMenu(request("PATCH", { ...item, name: "値上げ", unitPrice: 800, billingVersion: 0 }), context())
    expect((await addOrders(request("POST", { ...payload, requestId: randomUUID() }))).status).toBe(409)
    const [unchanged] = await database.select().from(schema.orders).where(eq(schema.orders.id, saved[0].id))
    expect(unchanged.unitPrice).toBe(500)
  })
  it("preserves source quantity and allocates shared dish remainders exactly", async () => {
    const item = await menuItem(333)
    const payload = { requestId: randomUUID(), orders: [{ table_id: tableId, menu_item_id: item.id, menu_version: 1, billing_version: 0, member_id: ownerMember, member_ids: [ownerMember, otherMember], unit_price: 333, quantity: 3 }] }
    const response = await addOrders(request("POST", payload))
    expect(response.status).toBe(200)
    const data = (await response.json()).data
    expect(data.map((row: { lineTotal: number }) => row.lineTotal)).toEqual([500, 499])
    expect(data[0]).toMatchObject({ sourceQuantity: 3, sourceUnitPrice: 333, quantity: 1 })
    const edit = { tableId, sharedGroupId: data[0].sharedGroupId, expected: data.map((o: { id: string; updatedAt: string }) => ({ id: o.id, updatedAt: o.updatedAt })), itemName: "シェア", totalAmount: 1332, sourceUnitPrice: 333, sourceQuantity: 4 }
    expect((await editShared(request("PATCH", edit))).status).toBe(200)
    expect((await editShared(request("PATCH", edit))).status).toBe(409)
  })
  it("rejects other-table members and deleted menu items", async () => {
    const item = await menuItem()
    const body = { requestId: randomUUID(), orders: [{ table_id: tableId, menu_item_id: item.id, menu_version: 1, billing_version: 0, member_id: String(randomUUID()), unit_price: 500, quantity: 1 }] }
    expect((await addOrders(request("POST", body))).status).toBe(400)
    expect((await deleteMenu(request("DELETE", { id: item.id, version: 1 }), context())).status).toBe(200)
    body.orders[0].member_id = ownerMember
    expect((await addOrders(request("POST", body))).status).toBe(409)
  })
  it("includes tax and cover in weighted settlement, preserves paid history, and blocks changing paid billing", async () => {
    const settings = { ...DEFAULT_BILLING, taxMode: "excluded" as const, coverCount: 4, coverUnitPrice: 300 }
    expect((await updateTable(request("PATCH", { billingSettings: settings, expectedBillingVersion: 0 }), context())).status).toBe(200)
    expect((await addOrders(request("POST", { requestId: randomUUID(), orders: [{ table_id: tableId, member_id: ownerMember, unit_price: 1000, quantity: 1 }] }))).status).toBe(200)
    const payload = { tableId, payerId: ownerMember, splitMode: "weighted", memberWeights: { [ownerMember]: "less", [otherMember]: "more" } }
    const response = await settle(request("POST", payload))
    expect(response.status).toBe(200)
    const saved = await response.json()
    expect(saved.totalAmount).toBe(2420); expect(saved.memberAmounts).toEqual({ [ownerMember]: 935, [otherMember]: 1485 })
    const paymentId = saved.data[0].id
    expect((await markPaid(request("PATCH", { isPaid: true }), context(paymentId))).status).toBe(200)
    const [paid] = await database.select().from(schema.payments).where(eq(schema.payments.id, paymentId))
    expect((await settle(request("POST", payload))).status).toBe(200)
    const [after] = await database.select().from(schema.payments).where(eq(schema.payments.id, paymentId))
    expect(after.paidAt).toEqual(paid.paidAt); expect(after.isPaid).toBe(true)
    expect((await updateTable(request("PATCH", { billingSettings: { ...settings, coverCount: 3 }, expectedBillingVersion: 1 }), context())).status).toBe(409)
    const read = await (await getPayments(request("GET", undefined, `?tableId=${tableId}`))).json()
    expect(read.needsRecalculation).toBe(false)
  })
  it("invalidates a saved settlement when billing changes and allows cover-only settlement", async () => {
    expect((await updateTable(request("PATCH", { billingSettings: { ...DEFAULT_BILLING, coverCount: 3, coverUnitPrice: 333 }, expectedBillingVersion: 0 }), context())).status).toBe(200)
    const response = await settle(request("POST", { tableId, payerId: ownerMember, splitMode: "equal" }))
    expect(response.status).toBe(200); expect((await response.json()).totalAmount).toBe(999)
    expect((await updateTable(request("PATCH", { billingSettings: { ...DEFAULT_BILLING, coverCount: 4, coverUnitPrice: 333 }, expectedBillingVersion: 1 }), context())).status).toBe(200)
    const read = await (await getPayments(request("GET", undefined, `?tableId=${tableId}`))).json()
    expect(read.needsRecalculation).toBe(true)
    expect(read.totalAmount).toBe(999); expect(read.bill.totalAmount).toBe(999)
  })
  it("restricts billing settings to the owner and all mutations after archive", async () => {
    state.userId = participant
    expect((await updateTable(request("PATCH", { billingSettings: DEFAULT_BILLING, expectedBillingVersion: 0 }), context())).status).toBe(403)
    await database.update(schema.tables).set({ isArchived: true }).where(eq(schema.tables.id, tableId))
    state.userId = owner
    expect((await saveMenu(request("POST", { requestId: randomUUID(), billingVersion: 0, items: [{ name: "料理", unitPrice: 100 }] }), context())).status).toBe(403)
  })
  it("rejects image reads from nonmembers before any provider call", async () => {
    state.userId = outsider
    const spy = vi.spyOn(globalThis, "fetch")
    expect((await readMenu(request("POST", {}), context())).status).toBe(403)
    expect(spy).not.toHaveBeenCalled(); spy.mockRestore()
  })
  it.each(["processing", "user quota", "table quota"])("rejects a reading before provider use when %s is reached", async limit => {
    vi.stubEnv("MENU_AI_PROVIDER", "gateway"); vi.stubEnv("AI_GATEWAY_URL", "http://localhost:8787"); vi.stubEnv("AI_GATEWAY_TOKEN", "test-token")
    const count = limit === "processing" ? 1 : limit === "user quota" ? 30 : 60
    await database.insert(schema.menuReadings).values(Array.from({ length: count }, () => ({ id: randomUUID(), tableId, userId: limit === "table quota" ? participant : owner, payloadHash: "fixture", status: limit === "processing" ? "processing" : "failed" })))
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher)
    const response = await readMenu(request("POST", { requestId: randomUUID(), billingVersion: 0, images: [{ mimeType: "image/png", dataBase64: "AAAA" }] }), context())
    expect(response.status).toBe(429); expect(fetcher).not.toHaveBeenCalled()
  })
  it("does not accept stale tax settings when saving menu items", async () => {
    await updateTable(request("PATCH", { billingSettings: { ...DEFAULT_BILLING, taxMode: "excluded" }, expectedBillingVersion: 0 }), context())
    expect((await saveMenu(request("POST", { requestId: randomUUID(), billingVersion: 0, items: [{ name: "料理", unitPrice: 500 }] }), context())).status).toBe(409)
    expect(await database.select().from(schema.menuItems).where(and(eq(schema.menuItems.tableId, tableId)))).toHaveLength(0)
  })
})
