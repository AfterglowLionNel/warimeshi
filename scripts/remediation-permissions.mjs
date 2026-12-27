/* global URL, fetch, AbortSignal, AbortController */
// Real local HTTP authorization matrix. Every database write is scoped to this run's synthetic IDs.
import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { execFileSync } from "node:child_process"
import { setTimeout as delay } from "node:timers/promises"
import postgres from "postgres"
import { encode } from "next-auth/jwt"

process.loadEnvFile(".env.local")
const origin = process.env.REMEDIATION_URL || "http://127.0.0.1:3100"
const database = new URL(process.env.DATABASE_URL)
assert.match(
  origin,
  /^http:\/\/127\.0\.0\.1:(?:3100|3112|3113)$/,
  "Only local development and build checks are allowed",
)
assert.equal(database.hostname, "127.0.0.1")
assert.equal(database.port, "55439")
assert.equal(database.pathname, "/warimeshi_dev")
const sql = postgres(process.env.DATABASE_URL, { max: 2 })
const run = randomUUID()
const prefix = `権限検証 ${run}`
const output = process.env.REMEDIATION_PERMISSIONS_EVIDENCE || ".artifacts/permissions/matrix.json"
const startedAt = new Date().toISOString()
const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim()
const sourceStatus = execFileSync("git", ["status", "--porcelain=v1"], { encoding: "utf8" })
const operationsPerCase = 31
const results = []
const throttles = []
const recovery = []
const people = []
const fixtureIds = new Set()
const recordTables = [
  "tables",
  "table_members",
  "orders",
  "payments",
  "taxi_records",
  "order_requests",
]
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex")

async function requestOnce(path, actor, method = "GET", body, stream = false) {
  const abort = new AbortController()
  try {
    const response = await fetch(origin + path, {
      method,
      headers: { Origin: origin, "Content-Type": "application/json", ...actor.headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
    })
    if (stream && response.status === 200) {
      const part = await response.body.getReader().read()
      return { status: response.status, data: { connected: !part.done && part.value.length > 0 } }
    }
    const raw = await response.text()
    let data
    try {
      data = JSON.parse(raw)
    } catch {
      data = { message: raw }
    }
    return { status: response.status, data, retryAfter: response.headers.get("retry-after") }
  } finally {
    abort.abort()
  }
}

async function api(path, actor, method = "GET", body, stream = false) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await requestOnce(path, actor, method, body, stream)
    if (response.status !== 429) return response
    const seconds = Number(response.retryAfter)
    assert.ok(
      Number.isFinite(seconds) && seconds > 0 && seconds <= 60,
      "Unexpected rate limit; do not bypass it",
    )
    throttles.push({
      path,
      method,
      role: actor.role || actor.label,
      at: new Date().toISOString(),
      retryAfterSeconds: seconds,
    })
    console.log(`Respecting Retry-After ${seconds}s for ${method} ${path.split("?")[0]}`)
    let remaining = seconds * 1000 + 100
    while (remaining > 0) {
      const wait = Math.min(30000, remaining)
      await delay(wait)
      remaining -= wait
    }
  }
  throw new Error("Rate limit persisted after the advertised wait")
}

async function person(label, guest) {
  const id = randomUUID()
  const token = guest ? randomUUID() : null
  await sql`insert into users (id, nickname, name, is_guest_user, guest_token, guest_token_expires_at)
    values (${id}, ${prefix + " " + label}, ${label}, ${guest}, ${token}, ${new Date(Date.now() + 86400000)})`
  const salt = "authjs.session-token"
  const jwt = guest
    ? null
    : await encode({
        secret: process.env.AUTH_SECRET,
        salt,
        token: { sub: id, id, name: label },
        maxAge: 3600,
      })
  const value = {
    id,
    label,
    guest,
    headers: guest ? { "X-Guest-Token": token } : { Cookie: `${salt}=${jwt}` },
  }
  people.push(value)
  return value
}

async function snapshot(id) {
  assert.ok(fixtureIds.has(id))
  const records = {}
  for (const name of recordTables) {
    const column = name === "tables" ? "id" : "table_id"
    // Identifiers come exclusively from the fixed list above.
    records[name] =
      await sql`select to_jsonb(t) as row from ${sql(name)} t where ${sql(column)} = ${id}`
    records[name] = records[name]
      .map(value => value.row)
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  }
  return records
}

async function reset(id, records) {
  assert.ok(fixtureIds.has(id) && records.tables.length === 1)
  assert.equal(records.tables[0].id, id)
  assert.ok(records.tables[0].name.startsWith(prefix))
  await sql.begin(async tx => {
    await tx`delete from tables where id = ${id} and name = ${records.tables[0].name}`
    for (const name of recordTables) {
      if (records[name].length) {
        assert.ok(records[name].every(row => (name === "tables" ? row.id : row.table_id) === id))
        await tx`insert into ${sql(name)} select * from jsonb_populate_recordset(null::${sql(name)}, ${tx.json(records[name])})`
      }
    }
  })
}

async function fixture(owner, guestMember, accountMember, actor, state) {
  const id = randomUUID()
  fixtureIds.add(id)
  await sql`insert into tables (id, owner_user_id, name, event_date, invite_token) values
    (${id}, ${owner.id}, ${prefix + " " + owner.label + " " + state + " " + actor.role}, '2026-09-09', ${randomUUID()})`
  const roster = []
  for (const user of [owner, guestMember, accountMember]) {
    const memberId = randomUUID()
    await sql`insert into table_members (id, table_id, user_id, display_name, is_master, is_guest) values
      (${memberId}, ${id}, ${user.id}, ${user.label}, ${user.id === owner.id}, ${user.guest})`
    roster.push({ id: memberId, userId: user.id })
  }
  const proxyId = randomUUID()
  const proxyCreator =
    actor.role.startsWith("departed") || actor.role === "account-member" ? actor.id : guestMember.id
  await sql`insert into table_members (id, table_id, display_name, is_guest, added_by_user_id) values
    (${proxyId}, ${id}, '代理参加者', true, ${proxyCreator})`
  const otherProxyId = randomUUID()
  await sql`insert into table_members (id, table_id, display_name, is_guest, added_by_user_id) values
    (${otherProxyId}, ${id}, '幹事の代理参加者', true, ${owner.id})`
  const ownerMember = roster[0].id
  const orderId = randomUUID()
  await sql`insert into orders (id, table_id, created_by_user_id, member_id, item_name, unit_price, quantity, line_total) values
    (${orderId}, ${id}, ${owner.id}, ${ownerMember}, '権限検証の料理', 1200, 1, 1200)`
  const memberOrderId = randomUUID()
  const ownMember = roster.find(value => value.userId === actor.id)?.id ?? roster[1].id
  await sql`insert into orders (id, table_id, created_by_user_id, member_id, item_name, unit_price, quantity, line_total) values
    (${memberOrderId}, ${id}, ${owner.id}, ${ownMember}, '本人分の料理', 400, 1, 400)`
  const sharedId = randomUUID()
  for (const member of roster.slice(0, 2)) {
    await sql`insert into orders (table_id, created_by_user_id, member_id, item_name, unit_price, quantity, line_total, is_shared, shared_group_id)
      values (${id}, ${owner.id}, ${member.id}, '共有料理', 300, 1, 300, true, ${sharedId})`
  }
  const calculated = await api("/api/payments", owner, "POST", {
    tableId: id,
    payerId: ownerMember,
    splitMode: "equal",
  })
  assert.equal(calculated.status, 200, "Fixture settlement must be valid before testing access")
  if (state !== "normal")
    await sql`update tables set is_locked = ${state === "locked"}, is_archived = ${state === "archived"}, archived_at = ${state === "archived" ? new Date() : null} where id = ${id}`
  return {
    id,
    ownerMember,
    ownMember,
    proxyId,
    otherProxyId,
    proxyCreator,
    orderId,
    memberOrderId,
    sharedId,
    roster,
    paymentId: calculated.data.data[0].id,
  }
}

try {
  const guestOwner = await person("guest-owner", true)
  const accountOwner = await person("account-owner", false)
  const guestMember = await person("guest-member", true)
  const accountMember = await person("account-member", false)
  const guestOutside = await person("guest-outside", true)
  const accountOutside = await person("account-outside", false)
  const departedGuest = await person("departed-guest", true)
  const departedAccount = await person("departed-account", false)
  for (const owner of [guestOwner, accountOwner])
    for (const state of ["normal", "locked", "archived"]) {
      const actors = [
        { ...owner, role: "owner", member: true },
        { ...guestMember, role: "guest-member", member: true },
        { ...accountMember, role: "account-member", member: true },
        { ...guestOutside, role: "guest-outside", member: false },
        { ...accountOutside, role: "account-outside", member: false },
        { ...departedGuest, role: "departed-guest", member: false },
        { ...departedAccount, role: "departed-account", member: false },
        { role: "anonymous", headers: {}, member: false },
      ]
      for (const actor of actors) {
        const f = await fixture(owner, guestMember, accountMember, actor, state)
        const initial = await snapshot(f.id)
        const baseline = digest(initial)
        const isOwner = actor.role === "owner"
        const readAllowed = actor.member && (state !== "archived" || isOwner)
        const writeAllowed = actor.member && state !== "archived"
        const status = allowed => (!actor.id ? 401 : allowed ? 200 : 403)
        const sharedExpected = initial.orders
          .filter(row => row.shared_group_id === f.sharedId)
          .map(row => ({ id: row.id, updatedAt: row.updated_at }))
        // 1件の編集は、読み込んだときの更新時刻を添える（別の人の変更を上書きしないための確認）。
        const stamp = orderId =>
          new Date(initial.orders.find(row => row.id === orderId).updated_at).toISOString()
        // 支払い済みの切り替えは、幹事・払う本人・受け取る人・その名前だけの参加者を足した人ができる。
        const firstPayment = initial.payments.find(row => row.id === f.paymentId)
        const ownMembers = f.roster
          .filter(member => member.userId === actor.id)
          .map(member => member.id)
        const paymentParty =
          isOwner ||
          [firstPayment.from_member_id, firstPayment.to_member_id].some(
            memberId =>
              ownMembers.includes(memberId) ||
              (memberId === f.proxyId && f.proxyCreator === actor.id),
          )
        const operations = [
          {
            name: "tables.list",
            path: "/api/tables",
            expected: actor.id ? 200 : 401,
            verify: data =>
              !actor.id || data.tables.some(table => table.id === f.id) === readAllowed,
          },
          ...["orders", "payments", "table-members", "taxi-records"].map(name => ({
            name: `${name}.read`,
            path: `/api/${name}?tableId=${f.id}`,
            expected: status(readAllowed),
          })),
          { name: "table.read", path: `/api/tables/${f.id}`, expected: status(readAllowed) },
          {
            name: "table.view",
            path: `/api/tables/${f.id}/view`,
            expected: status(readAllowed),
            unchanged: true,
            verify: data =>
              !readAllowed
                ? !data.table && !data.members && !data.orders
                : data.table.id === f.id &&
                  data.memberId === f.ownMember &&
                  data.members.length === 5 &&
                  data.orders.length === 4 &&
                  !("invite_password" in data.table) &&
                  !("password" in data) &&
                  data.members.every(m => !("email" in m) && !("guest_token" in m)),
          },
          {
            name: "events.read",
            path: `/api/tables/${f.id}/events`,
            stream: true,
            expected: status(readAllowed),
            verify: data => !readAllowed || data.connected,
          },
          {
            name: "orders.create",
            path: "/api/orders",
            method: "POST",
            body: {
              requestId: randomUUID(),
              orders: [
                {
                  table_id: f.id,
                  member_id: f.ownerMember,
                  item_name: "追加",
                  unit_price: 700,
                  quantity: 1,
                },
              ],
            },
            expected: status(writeAllowed),
            changed: true,
          },
          {
            name: "orders.edit-own",
            path: `/api/orders/${f.memberOrderId}`,
            method: "PATCH",
            body: { unit_price: 800, expected_updated_at: stamp(f.memberOrderId) },
            expected: status(writeAllowed),
            changed: true,
          },
          {
            name: "orders.edit-other",
            path: `/api/orders/${f.orderId}`,
            method: "PATCH",
            body: { unit_price: 800, expected_updated_at: stamp(f.orderId) },
            expected: status(writeAllowed),
            changed: true,
          },
          {
            name: "orders.delete-own",
            path: `/api/orders/${f.memberOrderId}`,
            method: "DELETE",
            expected: status(writeAllowed),
            changed: true,
          },
          {
            name: "orders.delete-other",
            path: `/api/orders/${f.orderId}`,
            method: "DELETE",
            expected: status(writeAllowed),
            changed: true,
          },
          {
            name: "orders.edit-shared",
            path: "/api/orders",
            method: "PATCH",
            body: {
              tableId: f.id,
              sharedGroupId: f.sharedId,
              expected: sharedExpected,
              itemName: "共有変更",
              totalAmount: 601,
            },
            expected: status(writeAllowed),
            changed: true,
          },
          {
            name: "payments.preview",
            path: "/api/payments/preview",
            method: "POST",
            body: { tableId: f.id, payerId: f.roster[1].id, splitMode: "equal" },
            expected: status(writeAllowed && isOwner),
            unchanged: true,
            verify: data =>
              !(writeAllowed && isOwner)
                ? !data.memberAmounts && !data.transfers
                : data.preview &&
                  data.payerId === f.roster[1].id &&
                  data.totalAmount === 2200 &&
                  data.transfers.length === 4 &&
                  Object.values(data.memberAmounts).every(amount => amount === 440),
          },
          {
            name: "payments.calculate",
            path: "/api/payments",
            method: "POST",
            body: { tableId: f.id, payerId: f.ownerMember, splitMode: "equal" },
            expected: status(writeAllowed && isOwner),
            verify: data =>
              !(writeAllowed && isOwner) ||
              (Object.values(data.memberAmounts).every(
                amount => Number.isSafeInteger(amount) && amount >= 0,
              ) &&
                Object.values(data.memberAmounts).reduce((sum, amount) => sum + amount, 0) ===
                  2200),
          },
          {
            name: "payments.mark-paid",
            path: `/api/payments/${f.paymentId}`,
            method: "PATCH",
            body: { isPaid: true },
            expected: status(writeAllowed && paymentParty),
            changed: true,
          },
          {
            name: "taxi.save",
            path: "/api/taxi-records",
            method: "POST",
            body: {
              tableId: f.id,
              baseRevision: null,
              vehicleType: "taxi",
              mode: "total",
              settings: { baseKm: 1, basePrice: 500, perKmPrice: 300, pickupFee: 0 },
              input: { totalAmount: "1000", totalPersonCount: 4 },
            },
            expected: status(writeAllowed),
            changed: true,
          },
          {
            name: "members.join-or-replay",
            path: "/api/table-members",
            method: "POST",
            body: { tableId: f.id, displayName: "本人" },
            expected: status(state !== "archived" && actor.member),
          },
          {
            name: "members.add-proxy",
            path: "/api/table-members",
            method: "POST",
            body: { tableId: f.id, displayName: "代理追加", isGuest: true },
            expected: status(writeAllowed && (state === "normal" || isOwner)),
            changed: true,
          },
          {
            name: "members.remove-proxy",
            path: `/api/table-members?memberId=${f.proxyId}`,
            method: "DELETE",
            expected: status(writeAllowed && (isOwner || actor.id === f.proxyCreator)),
            changed: true,
          },
          {
            name: "members.remove-other-proxy",
            path: `/api/table-members?memberId=${f.otherProxyId}`,
            method: "DELETE",
            expected: status(writeAllowed && isOwner),
            changed: true,
          },
          {
            name: "members.remove-proxy-with-paid-record",
            path: `/api/table-members?memberId=${f.proxyId}`,
            method: "DELETE",
            paidSetup: "proxy",
            expected:
              writeAllowed && (isOwner || actor.id === f.proxyCreator) ? 409 : status(false),
          },
          {
            name: "members.leave-or-remove-other",
            path: `/api/table-members?memberId=${isOwner ? f.roster[1].id : f.ownMember}`,
            method: "DELETE",
            expected: writeAllowed ? 409 : status(false),
          },
          {
            name: "members.remove-owner",
            path: `/api/table-members?memberId=${f.ownerMember}`,
            method: "DELETE",
            expected: status(false),
          },
          ...[1, 2].map(index => ({
            name: index === 1 ? "table.transfer-to-guest" : "table.transfer-to-member",
            path: `/api/tables/${f.id}/owner`,
            method: "POST",
            body: { newOwnerMemberId: f.roster[index].id },
            expected: status(writeAllowed && isOwner),
            changed: true,
            verify: (data, result) =>
              !(writeAllowed && isOwner) ||
              (data.newOwnerMemberId === f.roster[index].id &&
                result.tables[0].owner_user_id === f.roster[index].userId &&
                result.table_members.filter(m => m.is_master).length === 1 &&
                result.table_members.find(m => m.is_master)?.id === f.roster[index].id &&
                digest(result.payments) === digest(initial.payments) &&
                digest(result.orders) === digest(initial.orders)),
          })),
          {
            name: "table.transfer-to-proxy",
            path: `/api/tables/${f.id}/owner`,
            method: "POST",
            body: { newOwnerMemberId: f.proxyId },
            expected: writeAllowed && isOwner ? 400 : status(false),
            unchanged: true,
          },
          {
            name: "table.settings",
            path: `/api/tables/${f.id}`,
            method: "PATCH",
            body: { isLocked: state !== "locked" },
            expected: status(writeAllowed && isOwner),
            changed: true,
          },
          {
            name: "table.archive-or-restore",
            path: "/api/tables/archive",
            method: "POST",
            body: { tableId: f.id, archive: state !== "archived" },
            expected: status(isOwner),
            changed: true,
          },
          {
            name: "table.delete",
            path: `/api/tables/${f.id}`,
            method: "DELETE",
            expected: status(isOwner),
            changed: true,
          },
        ]
        assert.equal(operations.length, operationsPerCase)
        for (const op of operations) {
          await reset(f.id, initial)
          if (op.paidSetup)
            await sql`update payments set is_paid = true, paid_at = now() where table_id = ${f.id} and from_member_id = ${f.proxyId}`
          const before = op.paidSetup ? digest(await snapshot(f.id)) : baseline
          const response = await api(op.path, actor, op.method, op.body, op.stream)
          const result = await snapshot(f.id)
          const after = digest(result)
          const deniedUnchanged =
            op.expected >= 400 || response.status >= 400 ? after === before : true
          const allowedEffect = op.unchanged
            ? after === before
            : op.expected === 200 && op.changed
              ? after !== before
              : true
          const passed =
            response.status === op.expected &&
            deniedUnchanged &&
            allowedEffect &&
            (!op.verify || op.verify(response.data, result))
          results.push({
            owner: owner.label,
            state,
            role: actor.role,
            operation: op.name,
            method: op.method || "GET",
            expected: op.expected,
            actual: response.status,
            beforeHash: before,
            afterHash: after,
            deniedUnchanged,
            allowedEffect,
            passed,
            ...(passed ? {} : { response: response.data }),
          })
          if (!passed)
            console.log(
              `FAIL ${owner.label}/${state}/${actor.role}/${op.name}: expected ${op.expected}, actual ${response.status}, unchanged=${deniedUnchanged}`,
            )
        }
      }
      console.log(`Checked ${owner.label}/${state}: ${results.length} matrix cells so far`)
    }

  const f = await fixture(
    guestOwner,
    guestMember,
    accountMember,
    { ...guestOwner, role: "owner" },
    "normal",
  )
  assert.equal(
    (await api(`/api/payments/${f.paymentId}`, guestOwner, "PATCH", { isPaid: true })).status,
    200,
  )
  const beforeDisconnect = await snapshot(f.id)
  let blocked = false
  let interrupted
  for (let attempt = 0; attempt < 3; attempt++) {
    let releaseLock
    let lockReady
    const gate = new Promise(resolve => {
      releaseLock = resolve
    })
    const ready = new Promise(resolve => {
      lockReady = resolve
    })
    let lockPid
    const lock = sql.begin(async tx => {
      await tx`select id from tables where id = ${f.id} for update`
      lockPid = (await tx`select pg_backend_pid() as pid`)[0].pid
      lockReady()
      await gate
    })
    const abort = new AbortController()
    try {
      await Promise.race([ready, lock])
      const pending = fetch(origin + "/api/payments", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json", ...guestOwner.headers },
        body: JSON.stringify({ tableId: f.id, payerId: f.ownerMember, splitMode: "equal" }),
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
      }).then(
        response => ({ status: response.status, retryAfter: response.headers.get("retry-after") }),
        error => ({ errorName: error.name }),
      )
      for (let i = 0; i < 100; i++) {
        const waiting =
          await sql`select pid from pg_stat_activity where ${lockPid}::integer = any(pg_blocking_pids(pid))`
        if (waiting.length) {
          blocked = true
          break
        }
        await delay(25)
      }
      abort.abort()
      interrupted = await pending
    } finally {
      abort.abort()
      releaseLock()
      await lock
    }
    // 回数制限で止められた要求は、ロック待ちまで届いていない。案内された秒数だけ待ってから確かめ直す（制限は迂回しない）。
    if (interrupted.status !== 429) break
    const seconds = Number(interrupted.retryAfter)
    assert.ok(
      Number.isFinite(seconds) && seconds > 0 && seconds <= 60,
      "Unexpected rate limit; do not bypass it",
    )
    console.log(`Respecting Retry-After ${seconds}s before the lock-wait check`)
    await delay(seconds * 1000 + 100)
  }
  const replay = await api("/api/payments", guestOwner, "POST", {
    tableId: f.id,
    payerId: f.ownerMember,
    splitMode: "equal",
  })
  const afterDisconnect = await snapshot(f.id)
  recovery.push({
    name: "client disconnect during parent-lock wait and replay",
    blockedOnOurFixture: blocked,
    interrupted,
    retryStatus: replay.status,
    paidRowsPreserved: digest(beforeDisconnect.payments) === digest(afterDisconnect.payments),
    ordersPreserved: digest(beforeDisconnect.orders) === digest(afterDisconnect.orders),
    passed:
      blocked &&
      interrupted.errorName === "AbortError" &&
      replay.status === 200 &&
      digest(beforeDisconnect.payments) === digest(afterDisconnect.payments) &&
      digest(beforeDisconnect.orders) === digest(afterDisconnect.orders),
  })

  // Inject an exception only for this fixture, after the first payment insert.
  // The server transaction must roll back that first row before a retry succeeds.
  await sql`delete from payments where table_id = ${f.id}`
  const beforeFault = await snapshot(f.id)
  const functionName = `audit_fault_${run.replaceAll("-", "")}`
  assert.match(functionName, /^audit_fault_[a-f0-9]{32}$/)
  assert.ok(fixtureIds.has(f.id))
  let faultResponse
  try {
    await sql.unsafe(
      `create function ${functionName}() returns trigger language plpgsql as $$ begin if new.table_id = '${f.id}'::uuid and exists (select 1 from payments where table_id = new.table_id) then raise exception 'Synthetic second payment failure'; end if; return new; end; $$`,
    )
    await sql.unsafe(
      `create trigger ${functionName} before insert on payments for each row execute function ${functionName}()`,
    )
    faultResponse = await api("/api/payments", guestOwner, "POST", {
      tableId: f.id,
      payerId: f.ownerMember,
      splitMode: "equal",
    })
  } finally {
    await sql.unsafe(`drop trigger if exists ${functionName} on payments`)
    await sql.unsafe(`drop function if exists ${functionName}()`)
  }
  const afterFault = await snapshot(f.id)
  const retried = await api("/api/payments", guestOwner, "POST", {
    tableId: f.id,
    payerId: f.ownerMember,
    splitMode: "equal",
  })
  const afterRetry = await snapshot(f.id)
  const unique =
    new Set(afterRetry.payments.map(payment => payment.from_member_id)).size ===
    afterRetry.payments.length
  recovery.push({
    name: "second payment insert fails and transaction is retried",
    failureStatus: faultResponse.status,
    noPartialWrite: digest(beforeFault) === digest(afterFault),
    retryStatus: retried.status,
    paymentCount: afterRetry.payments.length,
    uniquePayers: unique,
    total: Object.values(retried.data.memberAmounts || {}).reduce((sum, amount) => sum + amount, 0),
    passed:
      faultResponse.status === 503 &&
      digest(beforeFault) === digest(afterFault) &&
      retried.status === 200 &&
      afterRetry.payments.length === 4 &&
      unique &&
      Object.values(retried.data.memberAmounts).reduce((sum, amount) => sum + amount, 0) === 2200,
  })
  for (const result of recovery) console.log(`${result.passed ? "PASS" : "FAIL"} ${result.name}`)
} finally {
  // Remove only IDs created by this run, also checking the unique name prefix.
  for (const id of fixtureIds)
    await sql`delete from tables where id = ${id} and name like ${prefix + "%"}`
  for (const person of people)
    await sql`delete from users where id = ${person.id} and nickname like ${prefix + "%"}`
  await sql.end()
  await mkdir(dirname(output), { recursive: true })
  await writeFile(
    output,
    JSON.stringify(
      {
        run,
        startedAt,
        finishedAt: new Date().toISOString(),
        sourceCommit,
        sourceStatus,
        origin,
        database: "127.0.0.1:55439/warimeshi_dev",
        fixtureSetup:
          "synthetic users and independent database state; real HTTP for every access decision; not OAuth or browser E2E",
        operationsPerCase,
        rolesPerOwner: 8,
        ownerTypes: 2,
        states: 3,
        throttles,
        recovery,
        results,
      },
      null,
      2,
    ) + "\n",
  )
}
assert.equal(results.length, operationsPerCase * 8 * 2 * 3)
assert.ok(
  results.every(result => result.passed),
  "Permission matrix failed; inspect recorded cells",
)
assert.ok(
  recovery.length === 2 && recovery.every(result => result.passed),
  "Interrupted settlement recovery failed",
)
console.log(
  `PASS: ${results.length} permission cells including unchanged data after denied requests`,
)
