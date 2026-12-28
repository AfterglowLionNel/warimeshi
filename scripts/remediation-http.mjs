/* global URL, fetch, AbortSignal, AbortController, TextDecoder */
// Local-only, real HTTP + isolated PostgreSQL regression. No production fixtures.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { get as httpGet } from "node:http"
import { mkdir, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import postgres from "postgres"
import { encode } from "next-auth/jwt"

process.loadEnvFile(".env.local")
const origin = process.env.REMEDIATION_URL || "http://127.0.0.1:3100"
const database = new URL(process.env.DATABASE_URL)
assert.equal(new URL(origin).hostname, "127.0.0.1", "Only the local dev server is allowed")
assert.equal(database.hostname, "127.0.0.1")
assert.equal(database.port, "55439")
assert.equal(database.pathname, "/warimeshi_dev")
const sql = postgres(process.env.DATABASE_URL, { max: 2 })
const run = randomUUID().slice(0, 8)
const evidencePath =
  process.env.REMEDIATION_EVIDENCE || ".artifacts/remediation/http-regression.json"
const results = []
const check = (name, condition, detail = {}) => {
  results.push({ name, passed: !!condition, ...detail })
  console.log(`${condition ? "PASS" : "FAIL"} ${name}`)
}
async function api(path, identity, method = "GET", body) {
  if (path === "/api/orders" && method === "POST" && body && !body.requestId)
    body = { requestId: randomUUID(), ...body }
  const response = await fetch(origin + path, {
    method,
    headers: { Origin: origin, "Content-Type": "application/json", ...identity },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  })
  return {
    status: response.status,
    data: await response.json(),
    retryAfter: response.headers.get("retry-after"),
  }
}
const must = result => {
  assert.ok(result.status < 300, JSON.stringify(result))
  return result.data
}
async function guest(name) {
  const data = must(
    await api("/api/auth/guest", {}, "POST", { displayName: `開発検証 ${name} ${run}` }),
  )
  return { id: data.userId, headers: { "X-Guest-Token": data.guestToken }, token: data.guestToken }
}
const invitations = new Map()
async function table(owner, suffix) {
  const { inviteToken } = must(
    await api("/api/tables", owner.headers, "POST", {
      tableName: `開発検証 ${run} ${suffix}`,
      eventDate: "2026-09-09",
      displayName: "幹事",
    }),
  )
  const list = must(await api("/api/tables", owner.headers)).tables
  const { id } = list.find(t => t.invite_token === inviteToken)
  invitations.set(id, inviteToken)
  return id
}
const invitation = (tableId, displayName) => ({
  tableId,
  inviteToken: invitations.get(tableId),
  displayName,
})
async function members(id, owner) {
  return must(await api(`/api/table-members?tableId=${id}`, owner.headers)).data
}
async function add(id, owner, memberId, price, extra = {}) {
  return api("/api/orders", owner.headers, "POST", {
    orders: [{ table_id: id, member_id: memberId, unit_price: price, quantity: 1, ...extra }],
  })
}
try {
  const people = []
  for (let i = 0; i < 10; i++) people.push(await guest(`${i + 1}`))
  check("ten guests on one IP", people.length === 10)
  const [owner, second, third, outsider] = people
  const id = await table(owner, "会計")
  check(
    "ID alone cannot grant participation",
    (
      await api("/api/table-members", second.headers, "POST", {
        tableId: id,
        displayName: "未招待",
      })
    ).status === 403,
  )
  const joined = await Promise.all(
    Array.from({ length: 10 }, () =>
      api("/api/table-members", second.headers, "POST", invitation(id, "参加者2")),
    ),
  )
  must(await api("/api/table-members", third.headers, "POST", invitation(id, "参加者3")))
  const roster = await members(id, owner)
  check(
    "concurrent joins are idempotent",
    joined.every(r => r.status === 200) && roster.length === 3,
  )
  const payer = roster.find(m => m.userId === owner.id).id
  check(
    "nonmember cannot read table DTO",
    (await api(`/api/tables/${id}`, outsider.headers)).status === 403,
  )
  check(
    "table view checks identity and membership",
    (await api(`/api/tables/${id}/view`, {})).status === 401 &&
      (await api(`/api/tables/${id}/view`, outsider.headers)).status === 403 &&
      must(await api(`/api/tables/${id}/view`, second.headers)).members.length === 3,
  )
  const storedTable = (await sql`select invite_token from tables where id = ${id}`)[0]
  const privatePage = await fetch(`${origin}/group/table/${storedTable.invite_token}`, {
    redirect: "manual",
  })
  const privateHtml = await privatePage.text()
  // Next.js emits a meta redirect after streaming starts; neither response may contain private props.
  const redirectsToJoin =
    (privatePage.status === 307 && privatePage.headers.get("location")?.includes("/group/join/")) ||
    (privatePage.status === 200 &&
      /<meta[^>]+http-equiv="refresh"[^>]+content="[^"]*\/group\/join\//.test(privateHtml))
  check(
    "anonymous detail redirects without private props",
    redirectsToJoin &&
      !privateHtml.includes("owner_user_id") &&
      !privateHtml.includes("invite_password") &&
      privatePage.headers.get("x-robots-tag")?.includes("noindex"),
    { status: privatePage.status, streamingRedirect: privatePage.status === 200 },
  )

  const created = must(await add(id, owner, payer, 1, { line_total: 999 }))
  check("forged total ignored", created.data[0].lineTotal === 1)
  check("decimal rejected", (await add(id, owner, payer, 0.1)).status === 400)
  check(
    "product limit rejected",
    (await add(id, owner, payer, 10000000, { quantity: 10000 })).status === 400,
  )
  const calculate = () =>
    api("/api/payments", owner.headers, "POST", { tableId: id, payerId: payer, splitMode: "equal" })
  const tiny = must(await calculate())
  check(
    "one yen / three conserves nonnegative yen",
    Object.values(tiny.memberAmounts).every(v => Number.isInteger(v) && v >= 0) &&
      Object.values(tiny.memberAmounts).reduce((a, b) => a + b, 0) === 1,
  )
  const adjusted = must(
    await api(`/api/orders/${created.data[0].id}`, owner.headers, "PATCH", {
      unit_price: 3200,
      expected_updated_at: created.data[0].updatedAt,
    }),
  ).data
  check(
    "stale delete cannot remove an updated item",
    (
      await api(
        `/api/orders/${adjusted.id}`,
        { ...owner.headers, "X-Order-Updated-At": created.data[0].updatedAt },
        "DELETE",
      )
    ).status === 409,
  )
  const first = must(await calculate())
  const payment = first.data.find(
    p => p.fromMemberId === roster.find(m => m.userId === second.id).id,
  )
  const paid = must(
    await api(`/api/payments/${payment.id}`, second.headers, "PATCH", { isPaid: true }),
  ).data
  const repeatedPaid = must(
    await api(`/api/payments/${payment.id}`, second.headers, "PATCH", { isPaid: true }),
  ).data
  check("repeated paid does not rewrite timestamp", paid.paidAt === repeatedPaid.paidAt)
  const repeated = must(await calculate())
  const saved = repeated.data.find(p => p.id === payment.id)
  check("recalculation retains paid ID/state/time", saved?.isPaid && saved.paidAt === paid.paidAt)
  const concurrent = await Promise.all([calculate(), calculate(), calculate()])
  const final = must(await api(`/api/payments?tableId=${id}`, owner.headers))
  check(
    "concurrent settlement produces two unique payments",
    concurrent.every(r => r.status === 200) &&
      final.data.length === 2 &&
      new Set(final.data.map(p => p.fromMemberId)).size === 2,
  )
  must(
    await api(`/api/orders/${created.data[0].id}`, owner.headers, "PATCH", {
      item_name: "同額の内容変更",
      expected_updated_at: adjusted.updatedAt,
    }),
  )
  check(
    "same-total change invalidates snapshot",
    must(await api(`/api/payments?tableId=${id}`, owner.headers)).needsRecalculation,
  )
  const unpaid = final.data.find(p => !p.isPaid)
  check(
    "stale amount cannot be marked paid",
    (await api(`/api/payments/${unpaid.id}`, owner.headers, "PATCH", { isPaid: true })).status ===
      409,
  )
  must(await add(id, owner, payer, 1000))
  check("changed paid obligation explicitly conflicts", (await calculate()).status === 409)
  check(
    "member deletion cannot erase paid records",
    (
      await api(
        `/api/table-members?memberId=${roster.find(m => m.userId === second.id).id}`,
        second.headers,
        "DELETE",
      )
    ).status === 409,
  )
  must(await api(`/api/payments/${payment.id}`, owner.headers, "PATCH", { isPaid: false }))
  const changed = must(await calculate())
  const newer = changed.data.find(
    p => p.fromMemberId === unpaid.fromMemberId && p.toMemberId === unpaid.toMemberId,
  )
  const oldButton = await api(`/api/payments/${unpaid.id}`, owner.headers, "PATCH", {
    isPaid: true,
  })
  const refreshed = must(await api(`/api/payments?tableId=${id}`, owner.headers))
  check(
    "old button cannot mark a changed transfer paid",
    newer &&
      newer.amount !== unpaid.amount &&
      newer.id !== unpaid.id &&
      oldButton.status === 404 &&
      refreshed.data.every(p => !p.isPaid && !p.paidAt),
  )
  check(
    "cross-origin state change denied",
    (
      await api(
        "/api/tables/archive",
        { ...owner.headers, Origin: "https://example.invalid" },
        "POST",
        { tableId: id, archive: true },
      )
    ).status === 403,
  )
  check(
    "forged forwarded host does not authorize origin",
    (
      await api(
        "/api/tables/archive",
        {
          ...owner.headers,
          Origin: "https://example.invalid",
          "X-Forwarded-Host": "example.invalid",
          "X-Forwarded-Proto": "https",
        },
        "POST",
        { tableId: id, archive: true },
      )
    ).status === 403,
  )
  check(
    "cookie-only guest recovery",
    (await api("/api/auth/guest", { Cookie: `wm_guest_token=${owner.token}` })).data.userId ===
      owner.id &&
      (await api("/api/tables", { Cookie: `wm_guest_token=${owner.token}` })).status === 200,
  )
  check(
    "invalid calendar day rejected",
    (
      await api("/api/tables", owner.headers, "POST", {
        tableName: "無効日",
        displayName: "テスト",
        eventDate: "2026-02-31",
      })
    ).status === 400,
  )
  for (const type of ["none", "remainder_roulette", "lucky_discount", "full_burden_roulette"]) {
    const calculation = must(
      await api("/api/payments", owner.headers, "POST", {
        tableId: id,
        payerId: payer,
        splitMode: "weighted",
        memberWeights: { [roster[0].id]: "less", [roster[1].id]: "more" },
        funAdjustment: type === "none" ? { type } : { type, targetMemberId: payer, amount: 500 },
      }),
    )
    const amounts = Object.values(calculation.memberAmounts)
    check(
      `weighted ${type} conserves yen`,
      amounts.every(v => Number.isSafeInteger(v) && v >= 0) &&
        amounts.reduce((a, b) => a + b, 0) === 4200,
    )
  }
  check(
    "fractional adjustment rejected",
    (
      await api("/api/payments", owner.headers, "POST", {
        tableId: id,
        payerId: payer,
        funAdjustment: { type: "lucky_discount", targetMemberId: payer, amount: 0.5 },
      })
    ).status === 400,
  )
  must(await calculate())
  const taxi = await api("/api/taxi-records", owner.headers, "POST", {
    tableId: id,
    baseRevision: null,
    vehicleType: "taxi",
    mode: "total",
    settings: { baseKm: 1, basePrice: 500, perKmPrice: 300, pickupFee: 0 },
    input: { totalAmount: "3200", totalPersonCount: 3 },
    result: { totalFare: -999 },
  })
  check(
    "guest taxi save/read",
    taxi.status === 200 &&
      (await api(`/api/taxi-records?tableId=${id}`, second.headers)).status === 200,
  )
  check(
    "taxi ignores client result and recomputes",
    taxi.data.data?.result?.totalFare === 3200 && taxi.data.data?.result?.remainder === 2,
  )
  const taxiPayload = {
    tableId: id,
    baseRevision: taxi.data.data?.id,
    vehicleType: "taxi",
    mode: "total",
    settings: { baseKm: 1, basePrice: 500, perKmPrice: 300, pickupFee: 0 },
    input: { totalAmount: "3300", totalPersonCount: 3 },
  }
  const taxiRace = await Promise.all([
    api("/api/taxi-records", owner.headers, "POST", taxiPayload),
    api("/api/taxi-records", second.headers, "POST", taxiPayload),
  ])
  check(
    "stale taxi revision conflicts",
    taxiRace.filter(r => r.status === 200).length === 1 &&
      taxiRace.filter(r => r.status === 409).length === 1,
  )
  const latestTaxiId = taxiRace.find(r => r.status === 200)?.data.data.id
  const invalidTaxiFares = []
  for (const totalAmount of ["12.5", "-1", "1e2", "0x10", "100000001", " ", ""]) {
    invalidTaxiFares.push(
      await api("/api/taxi-records", owner.headers, "POST", {
        ...taxiPayload,
        baseRevision: latestTaxiId,
        input: { totalAmount, totalPersonCount: 3 },
      }),
    )
  }
  check(
    "malformed taxi yen text rejected without saving",
    invalidTaxiFares.every(r => r.status === 400) &&
      must(await api(`/api/taxi-records?tableId=${id}`, owner.headers)).data.id === latestTaxiId,
  )
  const zeroTaxi = await api("/api/taxi-records", owner.headers, "POST", {
    ...taxiPayload,
    baseRevision: latestTaxiId,
    input: { totalAmount: "0", totalPersonCount: 3 },
  })
  check(
    "explicit zero-yen taxi saves and reloads",
    zeroTaxi.status === 200 &&
      zeroTaxi.data.data?.result?.totalFare === 0 &&
      zeroTaxi.data.data?.result?.perPerson === 0 &&
      must(await api(`/api/taxi-records?tableId=${id}`, owner.headers)).data.id ===
        zeroTaxi.data.data.id,
  )
  const latestPaymentId = must(await api(`/api/payments?tableId=${id}`, owner.headers)).data[0].id
  const bulk = await Promise.all(Array.from({ length: 12 }, () => add(id, owner, payer, 1)))
  check(
    "serialized writes do not exhaust the DB pool",
    bulk.every(r => r.status === 200),
  )
  const streamAbort = new AbortController()
  const streamResponse = await fetch(`${origin}/api/tables/${id}/events`, {
    headers: second.headers,
    signal: AbortSignal.any([streamAbort.signal, AbortSignal.timeout(15000)]),
  })
  const reader = streamResponse.body.getReader()
  const decoder = new TextDecoder()
  await reader.read() // initial connected event
  must(await add(id, owner, payer, 1))
  let eventText = ""
  for (let i = 0; i < 5 && !eventText.includes("order:created"); i++) {
    const part = await reader.read()
    if (part.done) break
    eventText += decoder.decode(part.value)
  }
  check("SSE receives committed order change", eventText.includes("order:created"))
  must(await api("/api/tables/archive", owner.headers, "POST", { tableId: id, archive: true }))
  const streamEnd = await reader.read()
  check("archive closes existing non-owner stream", streamEnd.done)
  streamAbort.abort()
  check(
    "archived table removed from participant list",
    !must(await api("/api/tables", second.headers)).tables.some(t => t.id === id),
  )
  check(
    "archived settings cannot change",
    (await api(`/api/tables/${id}`, owner.headers, "PATCH", { isLocked: false })).status === 403,
  )

  for (const route of [
    `/api/payments?tableId=${id}`,
    `/api/taxi-records?tableId=${id}`,
    `/api/orders?tableId=${id}`,
    `/api/table-members?tableId=${id}`,
    `/api/tables/${id}`,
    `/api/tables/${id}/view`,
  ]) {
    check(
      `archived member read denied ${route.split("?")[0]}`,
      (await api(route, second.headers)).status === 403,
    )
  }
  check(
    "archived owner reads receipt",
    (await api(`/api/payments?tableId=${id}`, owner.headers)).status === 200,
  )
  check("archived owner cannot mutate order", (await add(id, owner, payer, 100)).status === 403)
  check(
    "archived owner cannot change paid status",
    (await api(`/api/payments/${latestPaymentId}`, owner.headers, "PATCH", { isPaid: true }))
      .status === 403,
  )
  const leaveId = await table(owner, "退出")
  const retryMember = (await members(leaveId, owner))[0].id
  const retryPayload = {
    requestId: randomUUID(),
    orders: [
      {
        table_id: leaveId,
        member_id: retryMember,
        item_name: "再送検証",
        unit_price: 123,
        quantity: 1,
      },
    ],
  }
  const retries = await Promise.all(
    Array.from({ length: 5 }, () => api("/api/orders", owner.headers, "POST", retryPayload)),
  )
  const retryOrder = must(retries[0]).data[0]
  check(
    "concurrent order retries create one order",
    retries.every(r => r.status === 200 && r.data.data[0].id === retryOrder.id) &&
      must(await api(`/api/orders?tableId=${leaveId}`, owner.headers)).data.length === 1,
  )
  check(
    "changed payload cannot reuse an operation",
    (
      await api("/api/orders", owner.headers, "POST", {
        ...retryPayload,
        orders: [{ ...retryPayload.orders[0], unit_price: 124 }],
      })
    ).status === 409,
  )
  must(await api(`/api/orders/${retryOrder.id}`, owner.headers, "DELETE"))
  check(
    "delayed retry cannot resurrect a deleted order",
    (await api("/api/orders", owner.headers, "POST", retryPayload)).status === 409 &&
      must(await api(`/api/orders?tableId=${leaveId}`, owner.headers)).data.length === 0,
  )
  must(await api("/api/table-members", second.headers, "POST", invitation(leaveId, "退出する人")))
  const sharedRoster = await members(leaveId, owner)
  const shared = must(
    await add(leaveId, owner, sharedRoster[0].id, 1001, {
      member_ids: sharedRoster.map(m => m.id),
      is_shared: true,
    }),
  ).data
  check(
    "individual delete cannot split a shared dish",
    (await api(`/api/orders/${shared[0].id}`, owner.headers, "DELETE")).status === 409,
  )
  const sharedRequest = {
    tableId: leaveId,
    sharedGroupId: shared[0].sharedGroupId,
    expected: shared.map(o => ({ id: o.id, updatedAt: o.updatedAt })),
    itemName: "共有料理",
    totalAmount: 999,
  }
  check(
    "shared edit rejects nonmembers",
    (await api("/api/orders", outsider.headers, "PATCH", sharedRequest)).status === 403,
  )
  const sharedUpdated = must(await api("/api/orders", second.headers, "PATCH", sharedRequest)).data
  const summary = must(await api("/api/tables", owner.headers)).tables.find(t => t.id === leaveId)
  check(
    "count a shared dish once with every share included",
    summary.order_count === 1 && summary.total_amount === 999,
  )
  check(
    "shared dish updates atomically with exact sum",
    sharedUpdated.length === 2 &&
      sharedUpdated.reduce((sum, o) => sum + o.lineTotal, 0) === 999 &&
      sharedUpdated.every(o => o.itemName === "共有料理"),
  )
  check(
    "stale shared edit cannot overwrite current rows",
    (await api("/api/orders", owner.headers, "PATCH", sharedRequest)).status === 409,
  )
  const leaveMember = (await members(leaveId, owner)).find(m => m.userId === second.id)
  check(
    "cannot remove an allocated member",
    (await api(`/api/table-members?memberId=${leaveMember.id}`, second.headers, "DELETE"))
      .status === 409,
  )
  must(
    await api("/api/orders", owner.headers, "DELETE", {
      tableId: leaveId,
      sharedGroupId: sharedRequest.sharedGroupId,
      expected: sharedUpdated.map(row => ({ id: row.id, updatedAt: row.updatedAt })),
    }),
  )
  const retainedOrder = must(
    await add(
      leaveId,
      second,
      (await members(leaveId, owner)).find(m => m.userId === owner.id).id,
      100,
    ),
  ).data[0]
  check(
    "guest self-exit",
    (await api(`/api/table-members?memberId=${leaveMember.id}`, second.headers, "DELETE"))
      .status === 200,
  )
  check(
    "departed creator cannot change another member's order",
    (await api(`/api/orders/${retainedOrder.id}`, second.headers, "PATCH", { item_name: "退出後" }))
      .status === 403,
  )
  // Signed fixture exercises Auth.js session/HTTP authorization, not external OAuth.
  const accountId = randomUUID()
  await sql`insert into users (id, name, nickname) values (${accountId}, '開発認証fixture', '開発認証fixture')`
  const salt = "authjs.session-token"
  const jwt = await encode({
    secret: process.env.AUTH_SECRET,
    salt,
    token: { sub: accountId, id: accountId, name: "開発認証fixture" },
    maxAge: 3600,
  })
  const authHeaders = { Cookie: `${salt}=${jwt}` }
  const sessionCookies = headers =>
    headers.filter(v => /^(?:__Secure-)?authjs\.session-token(?:\.\d+)?=/.test(v))
  const documentHeaders = {
    ...authHeaders,
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
  }
  // Node fetch always sends Sec-Fetch-Mode: cors. Use http.get to emulate a real document load.
  const signedPage = await new Promise((resolve, reject) => {
    httpGet(
      origin + "/settings",
      { headers: documentHeaders, signal: AbortSignal.timeout(45000) },
      response => {
        response.resume()
        response.on("end", () => resolve(response))
        response.on("error", reject)
      },
    ).on("error", reject)
  })
  check(
    "AUTH: signed-in top-level navigation renews the session",
    signedPage.statusCode === 200 &&
      sessionCookies(signedPage.headers["set-cookie"] || []).some(v => !v.startsWith(salt + "=;")),
  )
  for (const path of ["/guide", "/guide/ai", "/taxi", "/calc", "/menu"]) {
    const page = await fetch(origin + path, { signal: AbortSignal.timeout(45000) })
    const html = await page.text()
    check(
      `GUIDE: ${path} has no accordion disclosures`,
      page.ok && !/<(?:details|summary)\b/i.test(html),
    )
    const visible = html.replace(/<(script|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    const menus = [
      ...visible.matchAll(/<nav\b[^>]*aria-label="メインメニュー"[^>]*>([\s\S]*?)<\/nav>/g),
    ]
    check(
      `NAV: ${path} desktop and mobile menus share the tool order`,
      menus.length === 2 &&
        menus.every(
          ([, menu]) =>
            [...menu.matchAll(/href="([^"]+)"/g)].map(match => match[1]).join(" ") ===
            "/group /taxi /calc /solo /menu",
        ),
    )
    if (path === "/menu") {
      for (const [kind, closeLabel, guideLink] of [
        ["ai", "写真や会話から記録の案内を閉じる", "AI連携の使い方"],
        ["line", "LINEの案内を閉じる", "LINEで使う"],
      ]) {
        const dismissed = await fetch(origin + path, {
          headers: { Cookie: `wm_hide_${kind}_guest=1` },
        })
        const after = await dismissed.text()
        check(
          `NAV: menu honors the shared ${kind} notice preference and retains a guide link`,
          visible.includes(closeLabel) &&
            dismissed.ok &&
            !after.includes(closeLabel) &&
            after.includes(guideLink),
        )
      }
    }
    if (path === "/guide/ai") {
      check(
        "GUIDE: setup precedes the examples and the initial view is not a chat",
        visible.includes("接続手順へ") &&
          visible.indexOf("接続手順へ") < visible.indexOf('data-example="receipt"') &&
          !visible.includes("example-window") &&
          !visible.includes("example-compose"),
      )
      const action = html.match(/href="(https:\/\/claude\.ai\/customize\/connectors\?[^"]+)"/)?.[1]
      const link = action && new URL(action.replaceAll("&amp;", "&"))
      check(
        "GUIDE: Claude setup sends only the public name and endpoint in a prefilled add dialog",
        link &&
          !link.hash &&
          link.searchParams.size === 3 &&
          link.searchParams.get("modal") === "add-custom-connector" &&
          link.searchParams.get("connectorName") === "warimeshi" &&
          link.searchParams.get("connectorUrl") === "https://warimeshi.com/api/mcp",
      )
      check(
        "GUIDE: ChatGPT setup uses the official plugins page",
        html.includes('href="https://chatgpt.com/plugins"'),
      )
      check(
        "GUIDE: examples show a conversation and inert composer without a sample copy action",
        html.includes("example-window") &&
          html.includes("example-compose") &&
          html.includes("ボタンで追加する") &&
          !html.includes("この文をコピー"),
      )
    }
  }
  const preload = await fetch(origin + "/guide/ai", {
    headers: { ...authHeaders, RSC: "1", "Next-Router-Prefetch": "1", "Sec-Fetch-Dest": "empty" },
  })
  await preload.text()
  check(
    "AUTH: a delayed prefetch cannot restore a signed-out session",
    preload.status === 200 && !sessionCookies(preload.headers.getSetCookie()).length,
  )
  const mergeId = await table(outsider, "統合")
  must(await api("/api/table-members", authHeaders, "POST", invitation(mergeId, "ログイン参加者")))
  const mergeRoster = await members(mergeId, outsider)
  const originalOrder = must(
    await add(mergeId, outsider, mergeRoster.find(m => m.userId === outsider.id).id, 1234),
  ).data[0]
  check(
    "guest link requires matching ownership cookie",
    (await api("/api/auth/link-guest", authHeaders, "POST", { guestToken: outsider.token }))
      .status === 403,
  )
  const linked = await api(
    "/api/auth/link-guest",
    { Cookie: `${salt}=${jwt}; wm_guest_token=${outsider.token}` },
    "POST",
    { guestToken: outsider.token },
  )
  check(
    "overlapping guest/account membership merged",
    linked.status === 200 &&
      must(await api(`/api/table-members?tableId=${mergeId}`, authHeaders)).data.length === 1,
  )
  const mergedOrders = must(await api(`/api/orders?tableId=${mergeId}`, authHeaders)).data
  check(
    "linked order ID and total preserved",
    mergedOrders.length === 1 &&
      mergedOrders[0].id === originalOrder.id &&
      mergedOrders[0].lineTotal === 1234,
  )
  check(
    "linked guest token cannot authenticate",
    (await api("/api/auth/guest", outsider.headers)).status === 401,
  )
  const conflictingGuest = people[4]
  const conflictTable = await table(conflictingGuest, "支払済み統合")
  must(await api("/api/table-members", authHeaders, "POST", invitation(conflictTable, "会員")))
  const conflictRoster = await members(conflictTable, conflictingGuest)
  const conflictPayer = conflictRoster.find(m => m.userId === conflictingGuest.id).id
  const conflictOrder = must(await add(conflictTable, conflictingGuest, conflictPayer, 1234))
    .data[0]
  const conflictPayment = must(
    await api("/api/payments", conflictingGuest.headers, "POST", {
      tableId: conflictTable,
      payerId: conflictPayer,
    }),
  ).data[0]
  const conflictPaid = must(
    await api(`/api/payments/${conflictPayment.id}`, conflictingGuest.headers, "PATCH", {
      isPaid: true,
    }),
  ).data
  const conflict = await api(
    "/api/auth/link-guest",
    { Cookie: `${salt}=${jwt}; wm_guest_token=${conflictingGuest.token}` },
    "POST",
    { guestToken: conflictingGuest.token },
  )
  const retained = must(
    await api(`/api/payments?tableId=${conflictTable}`, conflictingGuest.headers),
  ).data[0]
  check(
    "paid merge conflicts without partial writes",
    conflict.status === 409 &&
      (await members(conflictTable, conflictingGuest)).length === 2 &&
      retained.id === conflictPaid.id &&
      retained.paidAt === conflictPaid.paidAt &&
      must(await api(`/api/orders?tableId=${conflictTable}`, conflictingGuest.headers)).data[0]
        .id === conflictOrder.id,
  )
  check(
    "query guest token rejected",
    (await api(`/api/auth/guest?token=${second.token}`, {})).status === 401,
  )
  check(
    "header guest token accepted",
    (await api("/api/auth/guest", second.headers)).status === 200,
  )

  // Password invitations: real local HTTP and encrypted DB storage, no external OAuth.
  const passwordCreated = must(
    await api("/api/tables", owner.headers, "POST", {
      tableName: `開発検証 ${run} パスワード`,
      eventDate: "2026-09-09",
      displayName: "幹事",
      usePassword: true,
    }),
  )
  const [passwordTable] =
    await sql`select id, invite_password from tables where invite_token = ${passwordCreated.inviteToken}`
  const passwordId = passwordTable.id
  const password = passwordCreated.invitePassword
  check(
    "generated password is encrypted at rest",
    typeof password === "string" &&
      password.length === 4 &&
      passwordTable.invite_password !== password &&
      passwordTable.invite_password.startsWith("enc:"),
  )
  const passwordJoin = identity => ({
    tableId: passwordId,
    inviteToken: passwordCreated.inviteToken,
    displayName: identity,
    invitePassword: password,
  })
  const readHtml = async (path, headers = {}) =>
    (
      await fetch(origin + path, {
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(45000),
      })
    ).text()
  const exposesPassword = (html, value) =>
    ["invite_password", "password"].some(key => {
      const field = `"${key}":"${value}"`
      return html.includes(field) || html.includes(JSON.stringify(field).slice(1, -1))
    })
  const detailPath = `/group/table/${passwordCreated.inviteToken}`
  const guestCookie = person => ({ Cookie: `wm_guest_token=${person.token}` })
  const ownerFirst = await readHtml(detailPath, guestCookie(owner))
  const ownerAgain = await readHtml(detailPath, guestCookie(owner))
  check(
    "guest owner password survives first render and reload",
    exposesPassword(ownerFirst, password) && exposesPassword(ownerAgain, password),
  )
  const preview = await readHtml(`/group/join/${passwordCreated.inviteToken}`)
  check(
    "invitation preview omits password and owner UUID",
    !exposesPassword(preview, password) &&
      !preview.includes(owner.id) &&
      !preview.includes(passwordTable.invite_password),
  )
  check(
    "missing invitation password denied",
    (
      await api("/api/table-members", second.headers, "POST", {
        tableId: passwordId,
        inviteToken: passwordCreated.inviteToken,
        displayName: "未入力",
      })
    ).status === 403,
  )
  check(
    "wrong invitation password denied",
    (
      await api("/api/table-members", second.headers, "POST", {
        ...passwordJoin("誤入力"),
        invitePassword: "WRONG",
      })
    ).status === 403,
  )
  check(
    "proxy guest flag cannot bypass membership",
    (
      await api("/api/table-members", people[6].headers, "POST", {
        tableId: passwordId,
        displayName: "偽の代理追加",
        isGuest: true,
      })
    ).status === 403,
  )
  check(
    "guest joins with normalized valid password",
    (
      await api("/api/table-members", second.headers, "POST", {
        ...passwordJoin("本人ゲスト"),
        invitePassword: ` ${password.toLowerCase()} `,
      })
    ).status === 200,
  )
  check(
    "signed account joins protected invitation",
    (await api("/api/table-members", authHeaders, "POST", passwordJoin("会員fixture"))).status ===
      200,
  )
  const participantPage = await readHtml(detailPath, guestCookie(second))
  const resume = async headers => (await readHtml("/", headers)).includes(detailPath)
  check(
    "HOME: an open table appears for its owner and participants",
    (await resume(guestCookie(owner))) &&
      (await resume(guestCookie(second))) &&
      (await resume(authHeaders)),
  )
  await sql`update tables set auto_lock_at=now() - interval '1 minute' where id=${passwordId}`
  check(
    "HOME: automatic closing removes the shortcut but preserves group history",
    !(await resume(guestCookie(owner))) &&
      !(await resume(authHeaders)) &&
      (await readHtml("/group", guestCookie(second))).includes(passwordCreated.inviteToken),
  )
  await sql`update tables set auto_lock_at=now() + interval '12 hours' where id=${passwordId}`
  const outsiderPage = await readHtml(detailPath, guestCookie(people[6]))
  check(
    "participant and outsider never receive password",
    !exposesPassword(participantPage, password) &&
      !exposesPassword(outsiderPage, password) &&
      !participantPage.includes(passwordTable.invite_password) &&
      !outsiderPage.includes(passwordTable.invite_password),
  )
  const memberView = must(await api(`/api/tables/${passwordId}/view`, second.headers))
  const ownerView = must(await api(`/api/tables/${passwordId}/view`, owner.headers))
  check(
    "sync never serializes credentials",
    [memberView, ownerView].every(
      view =>
        !exposesPassword(JSON.stringify(view), password) &&
        !JSON.stringify(view).includes(passwordTable.invite_password),
    ),
  )
  const remainingAttempts = []
  for (let i = 0; i < 15; i++)
    remainingAttempts.push(
      await api("/api/table-members", people[7].headers, "POST", {
        ...passwordJoin("上限確認"),
        invitePassword: "WRONG",
      }),
    )
  const limitedJoin = await api(
    "/api/table-members",
    people[7].headers,
    "POST",
    passwordJoin("待機確認"),
  )
  check(
    "fifteen attempts per person lead to 429 with retry time",
    remainingAttempts.every(r => r.status === 403) &&
      limitedJoin.status === 429 &&
      Number(limitedJoin.retryAfter) > 0,
  )
  const joinedMember = (await members(passwordId, owner)).find(m => m.userId === second.id)
  const replays = await Promise.all(
    Array.from({ length: 10 }, () =>
      api("/api/table-members", second.headers, "POST", {
        tableId: passwordId,
        displayName: "本人の再参加",
      }),
    ),
  )
  check(
    "existing membership can resume during password limit",
    replays.every(r => r.status === 200 && r.data.success && r.data.memberId === joinedMember.id) &&
      (await members(passwordId, owner)).length === 3,
  )
  must(await api(`/api/tables/${passwordId}`, owner.headers, "PATCH", { isLocked: true }))
  check("HOME: a manually closed table has no shortcut", !(await resume(guestCookie(second))))
  check(
    "locked invitation rejects new guest and keeps existing join",
    (
      await api("/api/table-members", third.headers, "POST", {
        tableId: passwordId,
        displayName: "追加",
        isGuest: true,
      })
    ).status === 403 &&
      (
        await api("/api/table-members", second.headers, "POST", {
          tableId: passwordId,
          displayName: "再開",
        })
      ).status === 200,
  )
  const lockedRoster = await members(passwordId, owner)
  const lockedOrder = await add(
    passwordId,
    second,
    lockedRoster.find(m => m.userId === second.id).id,
    123,
  )
  check("participation lock preserves existing member ordering", lockedOrder.status === 200)
  check(
    "participant cannot unlock or regenerate invitation",
    (
      await api(`/api/tables/${passwordId}`, third.headers, "PATCH", {
        isLocked: false,
        regenerateInviteToken: true,
      })
    ).status === 403,
  )
  const lockedTable = must(await api(`/api/tables/${passwordId}/view`, owner.headers)).table
  const rotate = { regenerateInvitePassword: true, expectedUpdatedAt: lockedTable.updated_at }
  const changePassword = (identity, data) =>
    api(`/api/tables/${passwordId}`, identity, "PATCH", data)
  check(
    "only the current owner may issue a password, with the current version",
    (await changePassword(second.headers, rotate)).status === 403 &&
      (await changePassword(owner.headers, { regenerateInvitePassword: true })).status === 400,
  )
  const attempts = await Promise.all([
    changePassword(owner.headers, rotate),
    changePassword(owner.headers, rotate),
  ])
  const afterRotation = must(await api(`/api/tables/${passwordId}/view`, owner.headers)).table
  check(
    "concurrent reissue commits once and leaves link, lock and billing intact",
    attempts
      .map(r => r.status)
      .sort()
      .join() === "200,409" &&
      afterRotation.is_locked &&
      lockedTable.invite_token === afterRotation.invite_token &&
      lockedTable.billing_version === afterRotation.billing_version &&
      lockedTable.auto_lock_at === afterRotation.auto_lock_at &&
      lockedTable.updated_at !== afterRotation.updated_at,
  )
  const rotatedOwnerPage = await readHtml(detailPath, guestCookie(owner))
  const nextPassword = rotatedOwnerPage
    .replaceAll('\\"', '"')
    .match(/"password":"([A-Z0-9]{4})"/)?.[1]
  const [storage] = await sql`select invite_password from tables where id = ${passwordId}`
  check(
    "fresh value in owner render only, encrypted in storage",
    nextPassword &&
      password !== nextPassword &&
      storage.invite_password.startsWith("enc:") &&
      storage.invite_password !== passwordTable.invite_password &&
      !exposesPassword(rotatedOwnerPage, password) &&
      !exposesPassword(await readHtml(detailPath, guestCookie(second)), nextPassword) &&
      !JSON.stringify([attempts, afterRotation]).includes('"' + nextPassword + '"'),
  )
  const tryJoin = code =>
    api("/api/table-members", people[6].headers, "POST", {
      ...passwordJoin("再発行確認"),
      invitePassword: code,
    })
  check(
    "reissue while locked does not open admission",
    (await tryJoin(nextPassword)).status === 403,
  )
  const reopened = must(
    await changePassword(owner.headers, {
      isLocked: false,
      expectedUpdatedAt: afterRotation.updated_at,
    }),
  )
  check("HOME: reopening restores the shortcut", await resume(guestCookie(second)))
  check(
    "reopening allows the new code only and preserves previous participants",
    Date.parse(reopened.autoLockAt) > Date.now() + 11.9 * 3600000 &&
      (await tryJoin(password)).status === 403 &&
      (await tryJoin(nextPassword)).status === 200 &&
      (await members(passwordId, owner)).some(m => m.id === joinedMember.id),
  )
  const renewed = must(
    await api(`/api/tables/${passwordId}`, owner.headers, "PATCH", { regenerateInviteToken: true }),
  )
  check(
    "invitation regeneration invalidates old preview",
    renewed.inviteToken !== passwordCreated.inviteToken &&
      (await readHtml(`/group/join/${passwordCreated.inviteToken}`)).includes("invalid_invite"),
  )
  const accountPasswordCreated = must(
    await api("/api/tables", authHeaders, "POST", {
      tableName: `開発検証 ${run} 会員パスワード`,
      eventDate: "2026-09-09",
      displayName: "会員幹事",
      usePassword: true,
    }),
  )
  const accountOwnerPage = await readHtml(
    `/group/table/${accountPasswordCreated.inviteToken}`,
    authHeaders,
  )
  check(
    "account owner receives password in protected render",
    exposesPassword(accountOwnerPage, accountPasswordCreated.invitePassword),
  )
  const logout = await fetch(origin + "/auth/logout", {
    method: "POST",
    headers: { ...authHeaders, Origin: origin },
  })
  await logout.text()
  const cleared = sessionCookies(logout.headers.getSetCookie())
  check(
    "AUTH: logout expires the session without also renewing it",
    logout.status === 200 &&
      cleared.length > 0 &&
      cleared.every(
        v => v.startsWith(salt + "=;") && /(?:Expires=Thu, 01 Jan 1970|Max-Age=0)/i.test(v),
      ),
  )
} finally {
  await sql.end()
  await mkdir(dirname(evidencePath), { recursive: true })
  await writeFile(
    evidencePath,
    JSON.stringify(
      {
        run,
        time: new Date().toISOString(),
        origin,
        externalOAuth: "not tested; locally signed fixture only",
        results,
      },
      null,
      2,
    ) + "\n",
  )
}
assert.ok(
  results.length > 0 && results.every(r => r.passed),
  "Some regressions failed; inspect evidence",
)
