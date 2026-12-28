import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
const state = vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL
  if (!url || !new URL(url).pathname.startsWith("/warimeshi_remediation_test"))
    throw new Error("An isolated TEST_DATABASE_URL is required")
  process.env.DATABASE_URL = url
  process.env.AUTH_URL = "http://localhost:3000"
  delete process.env.UPSTASH_REDIS_REST_URL
  delete process.env.UPSTASH_REDIS_REST_TOKEN
  return { account: "", guest: "", email: "" }
})
vi.mock("@/lib/auth/request-user", () => ({
  requestUserId: async (r: Request) => r.headers.get("x-test-user"),
}))
vi.mock("@/lib/auth", () => ({
  auth: async () => ({ user: { id: state.account, email: state.email } }),
}))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: state.guest }) }) }))
import { db, queryClient, migrationClient } from "@/lib/db"
import {
  menuItems,
  orders,
  payments,
  tableMembers,
  tables,
  taxiRecords,
  users,
} from "@/lib/db/schema"
import { eq, isNull, sql } from "drizzle-orm"
import * as orderRoute from "@/app/api/orders/route"
import * as editRoute from "@/app/api/orders/[id]/route"
import * as paymentRoute from "@/app/api/payments/route"
import * as paidRoute from "@/app/api/payments/[id]/route"
import * as memberRoute from "@/app/api/table-members/route"
import * as tableRoute from "@/app/api/tables/[id]/route"
import * as taxiRoute from "@/app/api/taxi-records/route"
import * as profileRoute from "@/app/api/users/profile/route"
import * as linkRoute from "@/app/api/auth/link-guest/route"
import { tableWrite } from "@/lib/db/table-write"
import { NextResponse } from "next/server"

const request = (path: string, user: string, body?: unknown, method = body ? "POST" : "GET") =>
  new Request(`http://localhost:3000${path}`, {
    method,
    headers: {
      origin: "http://localhost:3000",
      "content-type": "application/json",
      "x-test-user": user,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
let owner: string,
  guest: string,
  outsider: string,
  tableId: string,
  memberIds: string[],
  token: string
beforeEach(async () => {
  await db.execute(sql`TRUNCATE users CASCADE`)
  const people = await db
    .insert(users)
    .values([
      { nickname: "owner" },
      {
        nickname: "guest",
        isGuestUser: true,
        guestToken: randomUUID(),
        guestTokenExpiresAt: new Date(Date.now() + 3600000),
      },
      { nickname: "outsider" },
    ])
    .returning()
  ;[owner, guest, outsider] = people.map(p => p.id)
  state.account = owner
  state.email = ""
  state.guest = people[1].guestToken!
  token = randomUUID()
  const [table] = await db
    .insert(tables)
    .values({
      ownerUserId: owner,
      name: "isolated fixture",
      eventDate: new Date(),
      inviteToken: token,
    })
    .returning()
  tableId = table.id
  const members = await db
    .insert(tableMembers)
    .values([
      { tableId, userId: owner, displayName: "owner", isMaster: true },
      { tableId, userId: guest, displayName: "guest", isGuest: true },
      { tableId, displayName: "proxy", isGuest: true, addedByUserId: owner },
    ])
    .returning()
  memberIds = members.map(m => m.id)
})
afterAll(async () => {
  await queryClient.end()
  await migrationClient.end()
})
const payload = (amount = 3200) => ({
  requestId: randomUUID(),
  orders: [
    { table_id: tableId, member_id: memberIds[0], unit_price: amount, quantity: 1, line_total: 1 },
  ],
})
const settle = () =>
  paymentRoute.POST(request("/api/payments", owner, { tableId, payerId: memberIds[0] }))

describe("real PostgreSQL route regressions", () => {
  it("derives amounts, replays concurrent sends, rejects changed and deleted replays", async () => {
    const data = payload()
    const results = await Promise.all(
      Array.from({ length: 5 }, () => orderRoute.POST(request("/api/orders", owner, data))),
    )
    expect(results.map(r => r.status)).toEqual([200, 200, 200, 200, 200])
    const saved = await db.select().from(orders)
    expect(saved).toHaveLength(1)
    expect(saved[0].lineTotal).toBe(3200)
    expect(
      (
        await orderRoute.POST(
          request("/api/orders", owner, {
            ...data,
            orders: [{ ...data.orders[0], unit_price: 99 }],
          }),
        )
      ).status,
    ).toBe(409)
    expect(
      (await editRoute.DELETE(request("/", owner, undefined, "DELETE"), ctx(saved[0].id))).status,
    ).toBe(200)
    expect((await orderRoute.POST(request("/api/orders", owner, data))).status).toBe(409)
    expect(await db.select().from(orders)).toHaveLength(1)
  })
  it("replays an order that was partly deleted and handed to other people", async () => {
    const [late] = await db
      .insert(tableMembers)
      .values({ tableId, displayName: "late", isGuest: true, addedByUserId: owner })
      .returning()
    const [first, second, third] = memberIds
    const line = (item_name: string, people: string[]) => ({
      table_id: tableId,
      member_id: people[0],
      ...(people.length > 1 ? { member_ids: people } : {}),
      item_name,
      unit_price: 900,
      quantity: 1,
    })
    const data = {
      requestId: randomUUID(),
      orders: [line("edamame", [first]), line("hotpot", [first, second])],
    }
    const send = () => orderRoute.POST(request("/api/orders", owner, data))
    const active = () => db.select().from(orders).where(isNull(orders.deletedAt))
    const versions = async () =>
      (await active()).map(row => ({ id: row.id, updatedAt: row.updatedAt }))
    expect((await send()).status).toBe(200)
    const [edamame] = (await active()).filter(row => row.itemName === "edamame")
    expect(
      (await editRoute.DELETE(request("/", owner, undefined, "DELETE"), ctx(edamame.id))).status,
    ).toBe(200)
    const [{ sharedGroupId }] = await active()
    const reassigned = await orderRoute.PATCH(
      request(
        "/api/orders",
        owner,
        { tableId, sharedGroupId, expected: await versions(), memberIds: [third, late.id] },
        "PATCH",
      ),
    )
    expect(reassigned.status).toBe(200)
    expect(await (await send()).json()).toMatchObject({ replayed: true })
    expect((await active()).map(row => row.lineTotal)).toEqual([450, 450])
    const deleted = await orderRoute.DELETE(
      request(
        "/api/orders",
        owner,
        { tableId, sharedGroupId, expected: await versions() },
        "DELETE",
      ),
    )
    expect(deleted.status).toBe(200)
    expect((await send()).status).toBe(409)
    expect(await active()).toHaveLength(0)
  })
  // メニューの画面は、登録の結果が分からなければ、税や価格が変わっていても同じ内容を送り直す。
  it("replays a saved menu order after the price and the tax settings have changed", async () => {
    const [beer] = await db
      .insert(menuItems)
      .values({ tableId, name: "beer", unitPrice: 550 })
      .returning()
    const [{ billingVersion }] = await db.select().from(tables).where(eq(tables.id, tableId))
    const data = {
      requestId: randomUUID(),
      orders: [
        {
          table_id: tableId,
          member_id: memberIds[0],
          menu_item_id: beer.id,
          menu_version: beer.version,
          billing_version: billingVersion,
          item_name: beer.name,
          unit_price: beer.unitPrice,
          quantity: 2,
        },
      ],
    }
    const send = (body: unknown) => orderRoute.POST(request("/api/orders", owner, body))
    expect((await send(data)).status).toBe(200)

    await db.update(menuItems).set({ unitPrice: 600, version: beer.version + 1 })
    await db.update(tables).set({ billingVersion: billingVersion + 1 })
    const again = await send(data)
    expect(again.status).toBe(200)
    expect(await again.json()).toMatchObject({ replayed: true, data: [{ lineTotal: 1100 }] })
    expect((await send({ ...data, requestId: randomUUID() })).status).toBe(409)
    expect(await db.select().from(orders)).toHaveLength(1)
  })

  it("rejects decimal/overflow and duplicate sharing before persistence", async () => {
    for (const fields of [
      { unit_price: 1.5 },
      { unit_price: 10_000_000, quantity: 10000 },
      { member_ids: [memberIds[0], memberIds[0]] },
    ]) {
      const data = payload()
      expect(
        (
          await orderRoute.POST(
            request("/", owner, { ...data, orders: [{ ...data.orders[0], ...fields }] }),
          )
        ).status,
      ).toBe(400)
    }
    expect(await db.select().from(orders)).toHaveLength(0)
  })
  it("conserves a one-yen settlement and keeps IDs and paid dates under concurrency", async () => {
    await orderRoute.POST(request("/", owner, payload(1)))
    const small = await settle()
    expect(small.status).toBe(200)
    expect(Object.values((await small.json()).memberAmounts)).toEqual([1, 0, 0])
    await orderRoute.POST(request("/", owner, payload(3199)))
    const responses = await Promise.all(Array.from({ length: 5 }, settle))
    expect(responses.every(r => r.ok)).toBe(true)
    const saved = await db.select().from(payments)
    expect(saved).toHaveLength(2)
    const own = saved.find(p => p.fromMemberId === memberIds[1])!
    expect(
      (await paidRoute.PATCH(request("/", guest, { isPaid: true }, "PATCH"), ctx(own.id))).status,
    ).toBe(200)
    const [before] = await db.select().from(payments).where(eq(payments.id, own.id))
    expect((await settle()).status).toBe(200)
    const [after] = await db.select().from(payments).where(eq(payments.id, own.id))
    expect(after.id).toBe(before.id)
    expect(after.isPaid).toBe(true)
    expect(after.paidAt).toEqual(before.paidAt)
    await orderRoute.POST(request("/", owner, payload(300)))
    expect((await settle()).status).toBe(409)
    expect((await db.select().from(payments).where(eq(payments.id, own.id)))[0]).toEqual(after)
  })
  it("denies unrelated payment changes and archived reads/writes", async () => {
    await orderRoute.POST(request("/", owner, payload()))
    await settle()
    const saved = await db.select().from(payments)
    const other = saved.find(p => p.fromMemberId === memberIds[2])!
    expect(
      (await paidRoute.PATCH(request("/", guest, { isPaid: true }, "PATCH"), ctx(other.id))).status,
    ).toBe(403)
    expect((await tableRoute.GET(request("/", outsider), ctx(tableId))).status).toBe(403)
    await db.update(tables).set({ isArchived: true }).where(eq(tables.id, tableId))
    expect(
      (await paymentRoute.GET(request(`/api/payments?tableId=${tableId}`, guest))).status,
    ).toBe(403)
    expect((await orderRoute.GET(request(`/api/orders?tableId=${tableId}`, guest))).status).toBe(
      403,
    )
    expect(
      (await taxiRoute.GET(request(`/api/taxi-records?tableId=${tableId}`, guest))).status,
    ).toBe(403)
    expect((await orderRoute.POST(request("/", owner, payload()))).status).toBe(403)
    expect(
      (await paidRoute.PATCH(request("/", owner, { isPaid: true }, "PATCH"), ctx(other.id))).status,
    ).toBe(403)
    expect(
      (
        await memberRoute.DELETE(
          request(`/api/table-members?memberId=${memberIds[1]}`, guest, undefined, "DELETE"),
        )
      ).status,
    ).toBe(403)
    expect(
      (await paymentRoute.GET(request(`/api/payments?tableId=${tableId}`, owner))).status,
    ).toBe(200)
  })
  it("requires the invitation and serializes ten joins into one membership", async () => {
    const body = { tableId, displayName: "new" }
    expect((await memberRoute.POST(request("/", outsider, body))).status).toBe(403)
    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        memberRoute.POST(request("/", outsider, { ...body, inviteToken: token })),
      ),
    )
    expect(responses.every(r => r.status === 200)).toBe(true)
    expect(
      await db.select().from(tableMembers).where(eq(tableMembers.userId, outsider)),
    ).toHaveLength(1)
  })
  it("lets self-joined guests leave but preserves members with any history", async () => {
    expect(
      (
        await memberRoute.DELETE(
          request(`/api/table-members?memberId=${memberIds[1]}`, guest, undefined, "DELETE"),
        )
      ).status,
    ).toBe(200)
    await orderRoute.POST(request("/", owner, payload()))
    expect(
      (
        await memberRoute.DELETE(
          request(`/api/table-members?memberId=${memberIds[0]}`, owner, undefined, "DELETE"),
        )
      ).status,
    ).toBe(403)
    const [proxyOrder] = await db
      .insert(orders)
      .values({ tableId, memberId: memberIds[2], unitPrice: 10, quantity: 1, lineTotal: 10 })
      .returning()
    expect(
      (
        await memberRoute.DELETE(
          request(`/api/table-members?memberId=${memberIds[2]}`, owner, undefined, "DELETE"),
        )
      ).status,
    ).toBe(409)
    expect(await db.select().from(orders).where(eq(orders.id, proxyOrder.id))).toHaveLength(1)
  })
  it("edits shared orders atomically and rejects stale versions", async () => {
    const data = payload(3200)
    Object.assign(data.orders[0], { member_ids: memberIds })
    const created = await orderRoute.POST(request("/", owner, data))
    expect(created.status).toBe(200)
    const saved = await db.select().from(orders)
    const edit = {
      tableId,
      sharedGroupId: saved[0].sharedGroupId,
      expected: saved.map(o => ({ id: o.id, updatedAt: o.updatedAt.toISOString() })),
      itemName: "dish",
      totalAmount: 5,
    }
    // 参加していない人は直せない。参加者なら、ほかの人が入れた共有注文も直せる。
    expect((await orderRoute.PATCH(request("/", outsider, edit, "PATCH"))).status).toBe(403)
    expect((await orderRoute.PATCH(request("/", guest, edit, "PATCH"))).status).toBe(200)
    expect((await db.select().from(orders)).reduce((s, o) => s + o.lineTotal, 0)).toBe(5)
    expect((await orderRoute.PATCH(request("/", owner, edit, "PATCH"))).status).toBe(409)
  })
  it("recomputes guest taxi saves and detects revisions", async () => {
    const data = {
      tableId,
      baseRevision: null,
      vehicleType: "taxi",
      mode: "total",
      settings: { baseKm: 1, basePrice: 500, perKmPrice: 300, pickupFee: 0 },
      input: { totalAmount: "3200", totalPersonCount: 3 },
      result: { totalFare: 1 },
    }
    const res = await taxiRoute.POST(request("/", guest, data))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.result.totalFare).toBe(3200)
    expect((await taxiRoute.POST(request("/", guest, data))).status).toBe(409)
    expect(await db.select().from(taxiRecords)).toHaveLength(1)
  })
  it("merges duplicate guest membership without losing orders", async () => {
    await db.insert(orders).values({
      tableId,
      memberId: memberIds[1],
      unitPrice: 123,
      quantity: 1,
      lineTotal: 123,
      createdByUserId: guest,
    })
    const linked = await linkRoute.POST(request("/", owner, { guestToken: state.guest }))
    expect(linked.status).toBe(200)
    const members = await db.select().from(tableMembers)
    expect(members.filter(m => m.userId === owner)).toHaveLength(1)
    const saved = await db.select().from(orders)
    expect(saved[0].lineTotal).toBe(123)
    expect(saved[0].memberId).toBe(memberIds[0])
    expect(saved[0].createdByUserId).toBe(owner)
  })
  it("waits for another participant's shared order, then keeps one row per person", async () => {
    // 統合の当事者ではない人の注文を、保存の途中で止めておく。統合は会計の行のロックで待つ。
    const [friend] = await db
      .insert(tableMembers)
      .values({ tableId, userId: outsider, displayName: "friend" })
      .returning()
    let entered!: () => void, release!: () => void
    const saving = new Promise<void>(resolve => {
        entered = resolve
      }),
      released = new Promise<void>(resolve => {
        release = resolve
      })
    const order = tableWrite(
      tableId,
      "order:created",
      async tx => {
        const sharedGroupId = randomUUID()
        await tx.insert(orders).values(
          [memberIds[0], memberIds[1], friend.id].map((memberId, i) => ({
            tableId,
            memberId,
            unitPrice: i ? 333 : 334,
            quantity: 1,
            lineTotal: i ? 333 : 334,
            isShared: true,
            sharedGroupId,
          })),
        )
        entered()
        await released
        return NextResponse.json({})
      },
      outsider,
    )
    await saving
    const linked = linkRoute.POST(request("/", owner, { guestToken: state.guest }))
    try {
      await expect
        .poll(
          async () =>
            (
              await db.execute(
                sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
              )
            ).length,
          { timeout: 5000 },
        )
        .toBe(1)
    } finally {
      release()
    }
    expect([(await order).status, (await linked).status]).toEqual([200, 200])
    const saved = (await db.select().from(orders)).filter(row => !row.deletedAt)
    expect(saved.map(row => [row.memberId, row.lineTotal])).toEqual(
      expect.arrayContaining([
        [memberIds[0], 667],
        [friend.id, 333],
      ]),
    )
    expect(saved).toHaveLength(2)
  })

  it("rejects a settled guest merge without changing any related row", async () => {
    await orderRoute.POST(request("/", owner, payload()))
    await settle()
    const [payment] = await db.select().from(payments)
    expect(
      (await paidRoute.PATCH(request("/", owner, { isPaid: true }, "PATCH"), ctx(payment.id)))
        .status,
    ).toBe(200)
    const before = {
      users: await db.select().from(users),
      members: await db.select().from(tableMembers),
      orders: await db.select().from(orders),
      payments: await db.select().from(payments),
    }
    expect((await linkRoute.POST(request("/", owner, { guestToken: state.guest }))).status).toBe(
      409,
    )
    expect(await db.select().from(users)).toEqual(before.users)
    expect(await db.select().from(tableMembers)).toEqual(before.members)
    expect(await db.select().from(orders)).toEqual(before.orders)
    expect(await db.select().from(payments)).toEqual(before.payments)
  })
  it("allows one concurrent order edit and rejects stale or archived edits", async () => {
    await orderRoute.POST(request("/", owner, payload()))
    const [order] = await db.select().from(orders)
    const changes = {
      unit_price: 100,
      quantity: 2,
      expected_updated_at: order.updatedAt.toISOString(),
    }
    const responses = await Promise.all(
      [100, 200].map(unit_price =>
        editRoute.PATCH(request("/", owner, { ...changes, unit_price }, "PATCH"), ctx(order.id)),
      ),
    )
    expect(responses.map(r => r.status).sort()).toEqual([200, 409])
    await db.update(tables).set({ isArchived: true }).where(eq(tables.id, tableId))
    expect(
      (
        await tableRoute.PATCH(
          request("/", owner, { regenerateInviteToken: true }, "PATCH"),
          ctx(tableId),
        )
      ).status,
    ).toBe(403)
  })

  it("does not recover a deleted signed-in identity through a reused email or guest cookie", async () => {
    await db
      .update(users)
      .set({ email: "reused@example.invalid", nickname: "unchanged" })
      .where(eq(users.id, owner))
    state.account = randomUUID()
    state.email = "reused@example.invalid"
    expect((await profileRoute.GET()).status).toBe(403)
    expect(
      (await profileRoute.PATCH(request("/", state.account, { nickname: "attacker" }, "PATCH")))
        .status,
    ).toBe(403)
    expect((await db.select().from(users).where(eq(users.id, owner)))[0].nickname).toBe("unchanged")
    const { requestUserId } =
      await vi.importActual<typeof import("@/lib/auth/request-user")>("@/lib/auth/request-user")
    expect(await requestUserId(request("/", state.account))).toBeNull()
  })
  it("rolls back writes on exceptions and explicit rejected responses", async () => {
    for (const throws of [true, false]) {
      const res = await tableWrite(
        tableId,
        "order:created",
        async tx => {
          await tx
            .insert(orders)
            .values({ tableId, memberId: memberIds[0], unitPrice: 50, quantity: 1, lineTotal: 50 })
          if (throws) throw new Error("injected failure")
          return NextResponse.json({ error: "rejected" }, { status: 409 })
        },
        owner,
      )
      expect(res.status).toBe(throws ? 503 : 409)
      expect(await db.select().from(orders)).toHaveLength(0)
    }
  })
})
