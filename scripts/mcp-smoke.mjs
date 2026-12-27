/* global URL, fetch, AbortSignal, URLSearchParams */
// Local-only end-to-end check of the AI connector: OAuth (DCR + PKCE + consent) and every MCP tool.
// Uses synthetic users and bills in the dedicated development database. Never point it at production.
import { TextDecoder } from "node:util"
import { setTimeout as delay } from "node:timers/promises"
import assert from "node:assert/strict"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import postgres from "postgres"
import { encode } from "next-auth/jwt"

process.loadEnvFile(".env.local")
const origin = process.env.MCP_SMOKE_URL || "http://127.0.0.1:3100"
const database = new URL(process.env.DATABASE_URL)
assert.equal(new URL(origin).hostname, "127.0.0.1", "Only the local server is allowed")
assert.equal(database.hostname, "127.0.0.1")
assert.equal(database.port, "55439")
const sql = postgres(process.env.DATABASE_URL, { max: 2 })
const output = process.env.MCP_SMOKE_EVIDENCE || ".artifacts/mcp/smoke.json"
const results = []
const check = (name, condition, detail = {}) => {
  results.push({ name, passed: !!condition, ...detail })
  console.log(`${condition ? "PASS" : "FAIL"} ${name}`)
}
const run = randomUUID().slice(0, 8)

async function account(name) {
  const id = randomUUID()
  await sql`insert into users (id, nickname, name, email, is_guest_user) values (${id}, ${name}, ${name}, ${`mcp-smoke-${run}-${id.slice(0, 6)}@example.invalid`}, false)`
  const jwt = await encode({
    secret: process.env.AUTH_SECRET,
    salt: "authjs.session-token",
    token: { sub: id, id, name },
    maxAge: 3600,
  })
  return { id, cookie: `authjs.session-token=${jwt}` }
}
const b64url = buf => buf.toString("base64url")

async function connect(user, scope) {
  const redirect = "http://127.0.0.1:53682/callback"
  const reg = await fetch(origin + "/api/oauth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "mcp-smoke",
      redirect_uris: [redirect],
      token_endpoint_auth_method: "none",
    }),
  })
  const client = await reg.json()
  const verifier = b64url(randomBytes(32))
  const challenge = b64url(createHash("sha256").update(verifier).digest())
  const state = randomUUID()
  const authUrl = new URL(origin + "/api/oauth/authorize")
  for (const [k, v] of Object.entries({
    response_type: "code",
    client_id: client.client_id,
    redirect_uri: redirect,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    resource: origin + "/api/mcp",
    ...(scope ? { scope } : {}),
  }))
    authUrl.searchParams.set(k, v)
  const authorize = await fetch(authUrl, { redirect: "manual" })
  const consentPath = new URL(authorize.headers.get("location")).pathname
  const requestId = consentPath.split("/").at(-1)
  const page = await fetch(origin + consentPath, { headers: { Cookie: user.cookie } })
  const html = await page.text()
  const decision = await fetch(origin + "/api/oauth/authorize/decision", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, Cookie: user.cookie },
    body: JSON.stringify({ requestId, approve: true }),
  })
  const back = new URL((await decision.json()).redirect)
  const token = await fetch(origin + "/api/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: back.searchParams.get("code"),
      code_verifier: verifier,
      redirect_uri: redirect,
      client_id: client.client_id,
      resource: origin + "/api/mcp",
    }),
  })
  const tokens = await token.json()
  return {
    reg: reg.status,
    client,
    authorize: authorize.status,
    consentStatus: page.status,
    consentShowsApprove:
      html.includes("許可する") && html.includes("操作の詳細を見る") && !/<details\b/i.test(html),
    decision: decision.status,
    stateKept: back.searchParams.get("state") === state,
    iss: back.searchParams.get("iss"),
    code: back.searchParams.get("code"),
    verifier,
    redirect,
    tokenStatus: token.status,
    tokens,
  }
}

async function legacyRefresh(token) {
  const res = await fetch(origin + "/api/mcp", {
    headers: {
      "MCP-Protocol-Version": "2025-11-25",
      Accept: "text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(8000),
  })
  const reader = res.body.getReader()
  let events = ""
  try {
    while (events.length < 1000 && !events.includes("notifications/resources/list_changed")) {
      const { done, value } = await reader.read()
      if (done) break
      events += new TextDecoder().decode(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return (
    res.status === 200 &&
    events.includes("notifications/tools/list_changed") &&
    events.includes("notifications/resources/list_changed")
  )
}

async function readSubscription(token) {
  const version = "2026-07-28"
  const method = "subscriptions/listen"
  const params = {
    notifications: { toolsListChanged: true },
    _meta: {
      "io.modelcontextprotocol/protocolVersion": version,
      "io.modelcontextprotocol/clientInfo": { name: "mcp-smoke", version: "1" },
      "io.modelcontextprotocol/clientCapabilities": {},
    },
  }
  const res = await fetch(origin + "/api/mcp", {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": version,
      "Mcp-Method": method,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  })
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let data = ""
  try {
    while (data.length < 20000 && data.split("data:").length < 3) {
      const chunk = await reader.read()
      if (chunk.done) break
      data += decoder.decode(chunk.value, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return data
    .split("\n")
    .filter(line => line.startsWith("data: "))
    .map(line => JSON.parse(line.slice(6)))
}

let rpcId = 0
async function rpc(accessToken, method, params, extraHeaders = {}) {
  const send = () =>
    fetch(origin + "/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...extraHeaders,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
      signal: AbortSignal.timeout(30000),
    })
  let res = await send()
  // 1人あたり毎分 120 回の制限に当たったら、案内された秒数だけ待ってやり直す（制限は迂回しない）。
  for (let attempt = 0; res.status === 429 && attempt < 3; attempt++) {
    const seconds = Number(res.headers.get("retry-after"))
    assert.ok(Number.isFinite(seconds) && seconds > 0 && seconds <= 60, "Unexpected rate limit")
    console.log(`Respecting Retry-After ${seconds}s`)
    await delay(seconds * 1000 + 200)
    res = await send()
  }
  const text = await res.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    const line = text.split("\n").find(l => l.startsWith("data:"))
    data = line ? JSON.parse(line.slice(5)) : { raw: text.slice(0, 300) }
  }
  return { status: res.status, headers: Object.fromEntries(res.headers), data }
}
const tool = async (t, name, args) => {
  const r = await rpc(t, "tools/call", { name, arguments: args })
  const result = r.data.result ?? {}
  return {
    status: r.status,
    isError: !!result.isError,
    data: result.structuredContent ?? null,
    text: result.content?.[0]?.text,
    error: r.data.error,
  }
}

try {
  const owner = await account("MCP幹事")
  const other = await account("MCP参加者")

  async function notice(user, path = "/") {
    const res = await fetch(origin + path, { headers: { Cookie: user.cookie } })
    assert.equal(res.status, 200)
    return (await res.text()).includes('class="ai-notice"')
  }

  const prm = await fetch(origin + "/.well-known/oauth-protected-resource/api/mcp")
  const prmBody = await prm.json()
  check(
    "metadata: protected resource",
    prm.status === 200 &&
      prmBody.resource === origin + "/api/mcp" &&
      prmBody.authorization_servers?.[0] === origin,
    { body: prmBody },
  )
  const asm = await fetch(origin + "/.well-known/oauth-authorization-server")
  const asmBody = await asm.json()
  check(
    "metadata: authorization server",
    asm.status === 200 &&
      asmBody.code_challenge_methods_supported?.includes("S256") &&
      asmBody.authorization_response_iss_parameter_supported === true &&
      !!asmBody.registration_endpoint &&
      asmBody.scopes_supported?.includes("offline_access"),
  )

  const noAuth = await rpc(null, "tools/list", {})
  check(
    "mcp: 401 with WWW-Authenticate without token",
    noAuth.status === 401 && /resource_metadata=/.test(noAuth.headers["www-authenticate"] || ""),
  )
  const badOrigin = await rpc("x", "tools/list", {}, { Origin: "https://evil.example" })
  check("mcp: foreign Origin rejected", badOrigin.status === 403)

  const c = await connect(owner)
  check(
    "oauth: DCR, authorize, consent, decision, token",
    c.reg === 201 &&
      c.authorize === 302 &&
      c.consentStatus === 200 &&
      c.consentShowsApprove &&
      c.decision === 200 &&
      c.stateKept &&
      c.iss === origin &&
      c.tokenStatus === 200 &&
      !!c.tokens.access_token,
    { tokenStatus: c.tokenStatus },
  )
  const reuse = await fetch(origin + "/api/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: c.code,
      code_verifier: c.verifier,
      redirect_uri: c.redirect,
      client_id: c.client.client_id,
    }),
  })
  check("oauth: authorization code cannot be reused", reuse.status === 400)
  // コードの再利用で連携が失効するため、もう一度つなぐ
  const conn = await connect(owner)
  let access = conn.tokens.access_token
  const stored = await sql`select count(*)::int as n from oauth_tokens where token_hash = ${access}`
  check("oauth: tokens are stored only as hashes", stored[0].n === 0)
  const wrongVerifier = await connect(owner)
  check(
    "oauth: wrong PKCE verifier rejected",
    (
      await (
        await fetch(origin + "/api/oauth/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code: "nope",
            code_verifier: "a".repeat(43),
            client_id: wrongVerifier.client.client_id,
          }),
        })
      ).json()
    ).error === "invalid_grant",
  )

  const prompts = await Promise.all(["/", "/group", "/guide"].map(path => notice(owner, path)))
  check(
    "connected accounts skip setup on all three pages while other accounts see it",
    prompts.every(show => !show) && (await notice(other)),
  )
  const init = await rpc(access, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "mcp-smoke", version: "1" },
  })
  check(
    "mcp: initialize (2025-11-25 client)",
    init.status === 200 &&
      init.data.result?.serverInfo?.name === "warimeshi" &&
      /list_bills/.test(init.data.result?.instructions || ""),
    { protocolVersion: init.data.result?.protocolVersion },
  )
  const modern = await readSubscription(access)
  check(
    "mcp: subscribed clients receive a catalog refresh after acknowledgement",
    modern[0]?.method === "notifications/subscriptions/acknowledged" &&
      modern[1]?.method === "notifications/tools/list_changed",
  )
  check("mcp: 2025 authenticated SSE can refresh tools and widgets", await legacyRefresh(access))
  const catalog = await rpc(
    access,
    "tools/list",
    {
      _meta: {
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientInfo": { name: "mcp-smoke", version: "1" },
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    },
    { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/list" },
  )
  const schema = catalog.data.result?.tools?.find(
    t => t.name === "preview_bill_settings",
  )?.inputSchema
  check(
    "mcp: private no-cache catalog advertises prices without manual headcounts",
    catalog.data.result?.ttlMs === 0 &&
      catalog.data.result?.cacheScope === "private" &&
      catalog.headers["cache-control"]?.includes("no-store") &&
      schema?.properties?.chargeUnitPrice &&
      !("coverCount" in schema.properties) &&
      !schema.required?.includes("chargeUnitPrice"),
  )
  const list = await rpc(access, "tools/list", {})
  const names = (list.data.result?.tools ?? []).map(t => t.name)
  const recordReady = names.includes("share_record")
  const photosEnabled = process.env.LINE_IMAGES_ENABLED === "1"
  const expected = [
    "list_bills",
    "get_bill",
    "get_menu",
    "list_orders",
    "get_settlement",
    "get_share_link",
    "calculate_taxi",
    "get_taxi_split",
    "export_bill",
    "preview_settlement",
    "create_bill",
    "add_members",
    "remove_member",
    "save_menu",
    "set_payee_note",
    "share_record",
    "prepare_orders",
    "commit_orders",
    "update_order",
    "delete_order",
    "update_shared_order",
    "open_order_pad",
    "submit_pad_orders",
    "reassign_shared_order",
    "delete_shared_order",
    "rename_member",
    "edit_menu_item",
    "delete_menu_item",
    "update_bill_info",
    "set_join_lock",
    "archive_bill",
    "preview_transfer_ownership",
    "transfer_ownership",
    "preview_delete_bill",
    "delete_bill",
    "save_taxi_split",
    "preview_bill_settings",
    "update_bill_settings",
    "confirm_settlement",
    "mark_paid",
    ...(photosEnabled ? ["list_line_images", "get_line_image", "finish_line_image"] : []),
  ]
  check(
    `mcp: tools/list has ${expected.length} named tools with annotations`,
    names.length === expected.length &&
      expected.every(name => names.includes(name)) &&
      list.data.result.tools.every(
        t => t.annotations && typeof t.annotations.readOnlyHint === "boolean" && t.title,
      ),
    { names },
  )

  const created = await tool(access, "create_bill", {
    name: `MCP検証 ${run} 金曜の飲み会`,
    eventDate: "2026-11-27",
    displayName: "幹事",
    billing: { taxMode: "excluded", taxRate: 10, chargeUnitPrice: 100, coverUnitPrice: 300 },
    idempotencyKey: `k-${run}`,
  })
  const billId = created.data?.billId
  const createdAgain = await tool(access, "create_bill", {
    name: `MCP検証 ${run} 金曜の飲み会`,
    eventDate: "2026-11-27",
    displayName: "幹事",
    billing: { taxMode: "excluded", taxRate: 10, chargeUnitPrice: 100, coverUnitPrice: 300 },
    idempotencyKey: `k-${run}`,
  })
  check(
    "create_bill: created and idempotent on retry",
    !!billId && createdAgain.data?.billId === billId && createdAgain.data?.replayed === true,
  )
  await tool(access, "create_bill", {
    name: `MCP検証 ${run} 土曜の旅行`,
    eventDate: "2026-11-28",
    idempotencyKey: `k2-${run}`,
  })
  const search = await tool(access, "list_bills", { query: `${run}` })
  const searchFri = await tool(access, "list_bills", { query: `${run} 金曜` })
  const searchDate = await tool(access, "list_bills", { eventDate: "2026-11-28", query: run })
  const searchRange = await tool(access, "list_bills", {
    query: run,
    dateFrom: "2026-11-28",
    dateTo: "2026-11-30",
  })
  const searchOwner = await tool(access, "list_bills", { query: run, role: "organizer" })
  check(
    "list_bills: search by name/date/range/role, today, and flag ambiguity",
    search.data?.matched === 2 &&
      search.data?.needsChoice === true &&
      searchFri.data?.matched === 1 &&
      searchFri.data?.bills[0].billId === billId &&
      searchDate.data?.matched === 1 &&
      searchRange.data?.matched === 1 &&
      searchOwner.data?.matched === 2 &&
      /^\d{4}-\d{2}-\d{2}$/.test(search.data?.today || ""),
  )

  const added = await tool(access, "add_members", { billId, displayNames: ["田中", "佐藤"] })
  const addedAgain = await tool(access, "add_members", { billId, displayNames: ["田中"] })
  check(
    "add_members: adds and does not duplicate",
    added.data?.members?.length === 2 && addedAgain.data?.members?.[0].existed === true,
  )
  const bill = await tool(access, "get_bill", { billId })
  const members = bill.data.members
  const tanaka = members.find(m => m.displayName === "田中"),
    sato = members.find(m => m.displayName === "佐藤"),
    self = members.find(m => m.isSelf)
  check(
    "get_bill: members and billing",
    members.length === 3 &&
      bill.data.billing.taxMode === "excluded" &&
      bill.data.totals.totalAmount === 1320 &&
      bill.data.totals.chargeSubtotal === 300 &&
      bill.data.totals.coverCount === 3 &&
      !JSON.stringify(bill.data).includes("@example.invalid"),
  )

  const lines = [
    { itemName: "生ビール", unitPrice: 500, quantity: 2 },
    {
      itemName: "唐揚げ",
      unitPrice: 600,
      quantity: 1,
      sharedMemberIds: [self.memberId, tanaka.memberId, sato.memberId],
    },
  ]
  const wrong = await tool(access, "prepare_orders", {
    billId,
    orders: lines,
    expectedOrderSubtotal: 1700,
  })
  check(
    "prepare_orders: printed subtotal mismatch blocks confirmCode",
    wrong.data?.confirmCode === null && wrong.data?.mismatch?.orderSubtotal?.calculated === 1600,
  )
  const prep = await tool(access, "prepare_orders", {
    billId,
    orders: lines,
    expectedOrderSubtotal: 1600,
    expectedBillTotal: 3080,
  })
  check(
    "prepare_orders: totals in tax-excluded mode (1,600 + 900 cover + 300 charge + 10%)",
    prep.data?.billAfter?.totalAmount === 3080 && !!prep.data?.confirmCode,
    { billAfter: prep.data?.billAfter },
  )
  const tampered = await tool(access, "commit_orders", {
    billId,
    orders: [{ ...lines[0], unitPrice: 50 }, lines[1]],
    expectedOrderSubtotal: 1600,
    expectedBillTotal: 3080,
    confirmCode: prep.data.confirmCode,
  })
  check(
    "commit_orders: changed input after preview is rejected",
    tampered.isError && tampered.data?.code === "stale_preview",
  )
  const commitArgs = {
    billId,
    orders: lines,
    expectedOrderSubtotal: 1600,
    expectedBillTotal: 3080,
    confirmCode: prep.data.confirmCode,
  }
  const commits = await Promise.all(
    Array.from({ length: 5 }, () => tool(access, "commit_orders", commitArgs)),
  )
  const orderCount =
    await sql`select count(*)::int as n from orders where table_id = ${billId} and deleted_at is null`
  check(
    "commit_orders: 5 concurrent commits save once",
    commits.every(r => !r.isError) && orderCount[0].n === 4,
    { saved: orderCount[0].n },
  )

  const orders = await tool(access, "list_orders", { billId })
  const beer = orders.data.orders.find(o => o.itemName === "生ビール")
  const upd = await tool(access, "update_order", {
    orderId: beer.orderId,
    expectedUpdatedAt: beer.updatedAt,
    quantity: 3,
    memberId: tanaka.memberId,
  })
  const updStale = await tool(access, "update_order", {
    orderId: beer.orderId,
    expectedUpdatedAt: beer.updatedAt,
    quantity: 4,
  })
  check(
    "update_order: change quantity/owner, stale update rejected",
    upd.data?.quantity === 3 && upd.data?.memberId === tanaka.memberId && updStale.isError,
  )
  const group = orders.data.orders.filter(o => o.sharedGroupId)
  const sharedEdit = await tool(access, "update_shared_order", {
    billId,
    sharedGroupId: group[0].sharedGroupId,
    expected: group.map(o => ({ orderId: o.orderId, updatedAt: o.updatedAt })),
    itemName: "唐揚げ大盛り",
    unitPrice: 700,
    quantity: 2,
  })
  const sharedStale = await tool(access, "update_shared_order", {
    billId,
    sharedGroupId: group[0].sharedGroupId,
    expected: group.map(o => ({ orderId: o.orderId, updatedAt: o.updatedAt })),
    quantity: 3,
  })
  const sharedSum = (sharedEdit.data?.perMember ?? []).reduce((s2, o) => s2 + o.lineTotal, 0)
  check(
    "update_shared_order: re-split 700x2 exactly among 3, stale edit rejected",
    sharedEdit.data?.totalAmount === 1400 &&
      sharedSum === 1400 &&
      sharedEdit.data?.itemName === "唐揚げ大盛り" &&
      sharedStale.isError,
    { perMember: sharedEdit.data?.perMember?.map(o => o.lineTotal) },
  )
  const recentList = await tool(access, "list_bills", {})
  check(
    "list_bills: recently used bill comes first",
    recentList.data?.bills?.[0]?.billId === billId &&
      recentList.data?.bills?.[0]?.recentlyUsed === true,
  )
  const refreshed = await tool(access, "list_orders", { billId })
  const sharedRow2 = refreshed.data.orders.find(o => o.sharedGroupId)
  const delShared = await tool(access, "delete_order", {
    orderId: sharedRow2.orderId,
    expectedUpdatedAt: sharedRow2.updatedAt,
    expectedLineTotal: sharedRow2.lineTotal,
  })
  check(
    "delete_order: shared dish must be edited in the app",
    delShared.isError && delShared.data?.code === "shared_order",
  )

  const ps = await tool(access, "preview_bill_settings", {
    billId,
    taxMode: "excluded",
    taxRate: 8,
    chargeUnitPrice: 100,
    coverUnitPrice: 300,
  })
  const us = await tool(access, "update_bill_settings", {
    billId,
    taxMode: "excluded",
    taxRate: 8,
    chargeUnitPrice: 100,
    coverUnitPrice: 300,
    confirmCode: ps.data.confirmCode,
  })
  check(
    "bill settings: preview then update (10% -> 8%)",
    ps.data?.after?.taxRate === 8 &&
      us.data?.totals?.taxRate === 8 &&
      us.data?.totals?.totalAmount === Math.floor((2900 + 1200) * 1.08),
    { totals: us.data?.totals },
  )

  const legacySettings = {
    billId,
    taxMode: "excluded",
    taxRate: 8,
    coverUnitPrice: 300,
    coverCount: 99,
  }
  const compat = await tool(access, "preview_bill_settings", legacySettings)
  const compatible = await tool(access, "update_bill_settings", {
    ...legacySettings,
    confirmCode: compat.data?.confirmCode,
  })
  check(
    "mcp: old catalog uses live attendance and preserves unmentioned charges",
    compat.data?.after?.coverCount === 3 &&
      compatible.data?.totals?.chargeUnitPrice === 100 &&
      compatible.data?.totals?.totalAmount === us.data?.totals?.totalAmount,
  )
  const preserved = await tool(access, "preview_bill_settings", { billId, taxMode: "excluded" })
  check(
    "mcp: tax-only change leaves the other rates and prices intact",
    preserved.data?.after?.taxRate === 8 &&
      preserved.data?.after?.chargeUnitPrice === 100 &&
      preserved.data?.after?.coverUnitPrice === 300 &&
      preserved.data?.after?.totalAmount === us.data?.totals?.totalAmount,
  )
  const settleArgs = {
    billId,
    payerMemberId: self.memberId,
    splitMode: "weighted",
    weights: [{ memberId: tanaka.memberId, weight: "more" }],
    exemptMemberId: null,
  }
  const pv = await tool(access, "preview_settlement", settleArgs)
  const sum = pv.data.members.reduce((s, m) => s + m.amount, 0)
  check(
    "preview_settlement: amounts add up to the total",
    sum === pv.data.totalAmount && !!pv.data.confirmCode,
    { total: pv.data.totalAmount },
  )
  const cf = await tool(access, "confirm_settlement", {
    ...settleArgs,
    confirmCode: pv.data.confirmCode,
  })
  const gs = await tool(access, "get_settlement", { billId })
  check(
    "confirm_settlement and get_settlement",
    !cf.isError && gs.data?.status === "confirmed" && gs.data.payments.length === 2,
  )
  // 確定後に注文を変えると、古い確認コードは使えない
  const pv2 = await tool(access, "preview_settlement", settleArgs)
  const fresh = await tool(access, "list_orders", { billId })
  const beer2 = fresh.data.orders.find(o => o.itemName === "生ビール")
  await tool(access, "update_order", {
    orderId: beer2.orderId,
    expectedUpdatedAt: beer2.updatedAt,
    quantity: 2,
  })
  const stale = await tool(access, "confirm_settlement", {
    ...settleArgs,
    confirmCode: pv2.data.confirmCode,
  })
  check(
    "confirm_settlement: rejected after orders changed",
    stale.isError && stale.data?.code === "stale_preview",
  )
  const share = await tool(access, "get_share_link", { billId })
  check(
    "get_share_link: invite url without password",
    /\/group\/join\/[A-Za-z0-9]{12}$/.test(share.data?.inviteUrl || "") &&
      !("password" in (share.data || {})),
  )
  const taxi = await tool(access, "calculate_taxi", {
    mode: "dropoff",
    meterFare: 3200,
    stops: [
      { distanceKm: 1, dropCount: 1 },
      { distanceKm: 5, dropCount: 2 },
    ],
  })
  check("calculate_taxi: drop-off split", taxi.data?.result?.totalFare === 3200, {
    result: taxi.data?.result,
  })
  // 3km 地点で1人、7km 地点で2人。出発地からの距離で渡しても、区間の距離で渡しても同じ結果になる。
  const taxiArgs = { mode: "dropoff", meterFare: 4200, equalSurcharge: 600, splitMethod: "segment" }
  const fromStart = await tool(access, "calculate_taxi", {
    ...taxiArgs,
    stops: [
      { distanceFromStartKm: 3, dropCount: 1 },
      { distanceFromStartKm: 7, dropCount: 2 },
    ],
  })
  const perLeg = await tool(access, "calculate_taxi", {
    ...taxiArgs,
    stops: [
      { distanceKm: 3, dropCount: 1 },
      { distanceKm: 4, dropCount: 2 },
    ],
  })
  const amounts = r => (r.data?.stops || []).map(s => s.amountPerPerson).join("/")
  check(
    "calculate_taxi: distance from start equals per-leg distance",
    amounts(fromStart) === "800/2000" &&
      amounts(perLeg) === "800/2000" &&
      fromStart.data?.stops?.[1]?.distanceFromStartKm === 7,
    { fromStart: fromStart.data?.stops, perLeg: perLeg.data?.stops },
  )
  const sharedLegs = await tool(access, "calculate_taxi", {
    mode: "dropoff",
    meterFare: 3000,
    stops: [
      { distanceFromStartKm: 5, dropCount: 1 },
      { distanceFromStartKm: 6, dropCount: 1 },
      { distanceFromStartKm: 7, dropCount: 1 },
    ],
  })
  check(
    "calculate_taxi: splits each leg between passengers still riding",
    sharedLegs.data?.splitMethod === "segment" && amounts(sharedLegs) === "714/929/1357",
    { stops: sharedLegs.data?.stops },
  )
  const mixed = await tool(access, "calculate_taxi", {
    mode: "dropoff",
    meterFare: 3000,
    stops: [{ distanceKm: 3, distanceFromStartKm: 3, dropCount: 1 }],
  })
  const backwards = await tool(access, "calculate_taxi", {
    mode: "dropoff",
    meterFare: 3000,
    stops: [
      { distanceFromStartKm: 7, dropCount: 1 },
      { distanceFromStartKm: 3, dropCount: 1 },
    ],
  })
  check(
    "calculate_taxi: ambiguous or decreasing distances are rejected",
    mixed.isError && backwards.isError,
  )
  const urlName = await tool(access, "add_members", {
    billId,
    displayNames: ["https://evil.example"],
  })
  check("inputs with URLs are rejected", urlName.isError || urlName.error)

  // メニューの保存と、保存したメニューの商品での注文
  const menuArgs = {
    billId,
    categories: [
      {
        name: "飲み物",
        items: [
          { name: "ハイボール", unitPrice: 480 },
          { name: "ウーロン茶", unitPrice: 350 },
        ],
      },
      { name: "一品料理", items: [{ name: "だし巻き玉子", unitPrice: 520 }] },
    ],
  }
  const menuSaved = await tool(access, "save_menu", menuArgs)
  const menuAgain = await tool(access, "save_menu", menuArgs)
  const menu = await tool(access, "get_menu", { billId })
  check(
    "save_menu: saves categories once",
    menuSaved.data?.added === 3 &&
      menuAgain.data?.replayed === true &&
      menu.data?.itemCount === 3 &&
      menu.data?.categories?.[0]?.category === "飲み物" &&
      menu.data.categories[1].items[0].name === "だし巻き玉子" &&
      /#menu$/.test(menuSaved.data?.orderPageUrl || ""),
    { menu: menu.data },
  )
  const highball = menu.data.categories[0].items[0]
  const menuOrders = [{ menuItemId: highball.menuItemId, quantity: 2, memberId: sato.memberId }]
  const menuPrep = await tool(access, "prepare_orders", { billId, orders: menuOrders })
  const menuCommit = await tool(access, "commit_orders", {
    billId,
    orders: menuOrders,
    confirmCode: menuPrep.data?.confirmCode,
  })
  const unknownItem = await tool(access, "prepare_orders", {
    billId,
    orders: [{ menuItemId: billId, quantity: 1 }],
  })
  check(
    "orders from the saved menu use its name and price",
    menuPrep.data?.lines?.[0]?.itemName === "ハイボール" &&
      menuPrep.data.lines[0].lineTotal === 960 &&
      !menuCommit.isError &&
      unknownItem.data?.code === "unknown_menu_item",
    { lines: menuPrep.data?.lines },
  )

  // シェアした料理の組み替えと削除
  const dishOrders = [
    {
      itemName: "刺身盛り",
      unitPrice: 1000,
      quantity: 1,
      sharedMemberIds: [self.memberId, tanaka.memberId],
    },
  ]
  const dishPrep = await tool(access, "prepare_orders", { billId, orders: dishOrders })
  await tool(access, "commit_orders", {
    billId,
    orders: dishOrders,
    confirmCode: dishPrep.data?.confirmCode,
  })
  const dishRows = async () =>
    (await tool(access, "list_orders", { billId })).data.orders.filter(
      o => o.itemName === "刺身盛り",
    )
  const dish = await dishRows()
  const reassigned = await tool(access, "reassign_shared_order", {
    billId,
    sharedGroupId: dish[0].sharedGroupId,
    expected: dish.map(o => ({ orderId: o.orderId, updatedAt: o.updatedAt })),
    memberIds: [tanaka.memberId, sato.memberId, self.memberId],
  })
  const reassignStale = await tool(access, "reassign_shared_order", {
    billId,
    sharedGroupId: dish[0].sharedGroupId,
    expected: dish.map(o => ({ orderId: o.orderId, updatedAt: o.updatedAt })),
    memberIds: [tanaka.memberId, sato.memberId],
  })
  check(
    "reassign_shared_order: same total among the new members, stale rejected",
    reassigned.data?.perMember?.length === 3 &&
      reassigned.data.totalAmount === 1000 &&
      reassigned.data.perMember.map(o => o.lineTotal).join("/") === "334/333/333" &&
      reassignStale.isError,
    { perMember: reassigned.data?.perMember },
  )
  const dish2 = await dishRows()
  const dishDeleted = await tool(access, "delete_shared_order", {
    billId,
    sharedGroupId: dish2[0].sharedGroupId,
    expected: dish2.map(o => ({ orderId: o.orderId, updatedAt: o.updatedAt })),
  })
  check(
    "delete_shared_order: removes every row of the dish",
    dishDeleted.data?.deletedRows === 3 && (await dishRows()).length === 0,
  )

  const afterParty = await tool(access, "create_bill", {
    name: `MCP検証 ${run} 二次会`,
    eventDate: "2026-11-27",
    copyMembersFromBillId: billId,
    idempotencyKey: `k3-${run}`,
  })
  const afterPartyId = afterParty.data?.billId
  // AI アプリの中に出す注文の画面（MCP Apps）
  const toolDefs = list.data.result.tools
  const padTool = toolDefs.find(t => t.name === "open_order_pad"),
    submitTool = toolDefs.find(t => t.name === "submit_pad_orders")
  const padUri = padTool?._meta?.ui?.resourceUri
  const resources = await rpc(access, "resources/list", {})
  const padResource = await rpc(access, "resources/read", { uri: padUri })
  const padContent = padResource.data.result?.contents?.[0]
  check(
    "order pad: tool points to a ui:// resource served as an MCP App",
    padUri === "ui://warimeshi/order-pad.html" &&
      padTool._meta["ui/resourceUri"] === padUri &&
      submitTool?._meta?.ui?.visibility?.join() === "app" &&
      (resources.data.result?.resources ?? []).some(
        r => r.uri === padUri && r.mimeType === "text/html;profile=mcp-app",
      ) &&
      padContent?.mimeType === "text/html;profile=mcp-app" &&
      padContent.text.includes("globalThis.ExtApps") &&
      !/src="https?:|href="https?:/.test(padContent.text),
    { size: padContent?.text?.length },
  )
  const padCall = await rpc(access, "tools/call", { name: "open_order_pad", arguments: { billId } })
  const padResult = padCall.data.result ?? {}
  const padToken = padResult._meta?.["warimeshi/padToken"]
  check(
    "open_order_pad: menu and members for the pad, token only in _meta",
    padResult.structuredContent?.categories?.[0]?.items?.[0]?.menuItemId === highball.menuItemId &&
      padResult.structuredContent.members.length === 3 &&
      typeof padToken === "string" &&
      !JSON.stringify(padResult.structuredContent).includes(padToken) &&
      !padResult.content[0].text.includes(padToken),
  )
  const padLines = [
    { menuItemId: highball.menuItemId, quantity: 1, memberIds: [self.memberId] },
    {
      menuItemId: menu.data.categories[1].items[0].menuItemId,
      quantity: 2,
      memberIds: [tanaka.memberId, sato.memberId],
    },
  ]
  const countOrders = async () =>
    (
      await sql`select count(*)::int as n from orders where table_id = ${billId} and deleted_at is null`
    )[0].n
  const beforePad = await countOrders()
  const noToken = await tool(access, "submit_pad_orders", {
    billId,
    padToken: "aaaaaaaaaaaa.zzzz.bbbbbbbbbbbb",
    batchId: "batch-0001",
    lines: padLines,
  })
  const padSaved = await tool(access, "submit_pad_orders", {
    billId,
    padToken,
    batchId: "batch-0001",
    lines: padLines,
  })
  const padAgain = await tool(access, "submit_pad_orders", {
    billId,
    padToken,
    batchId: "batch-0001",
    lines: padLines,
  })
  check(
    "submit_pad_orders: needs the pad token, saves once per batch",
    noToken.isError &&
      noToken.data?.code === "expired_pad" &&
      noToken.data.saved === 0 &&
      padSaved.data?.saved === 3 &&
      padAgain.data?.replayed === true &&
      (await countOrders()) === beforePad + 3,
    { saved: padSaved.data, again: padAgain.data },
  )
  const otherBillToken = await tool(access, "submit_pad_orders", {
    billId: afterPartyId ?? billId,
    padToken,
    batchId: "batch-0002",
    lines: padLines,
  })
  check(
    "submit_pad_orders: a token for another bill is refused",
    !afterPartyId || otherBillToken.isError,
  )

  // 受け取り先・記録の共有・支払い済み・参加者の削除・前回のメンバー
  const payee = await tool(access, "set_payee_note", { billId, payeeNote: "PayPay: mcp-smoke" })
  const billWithRecord = await tool(access, "get_bill", { billId })
  check(
    "set_payee_note",
    payee.data?.payeeNote === "PayPay: mcp-smoke" &&
      billWithRecord.data?.payeeNote === "PayPay: mcp-smoke" &&
      billWithRecord.data?.menuItemCount === 3,
  )
  if (recordReady) {
    const recordOn = await tool(access, "share_record", { billId, enabled: true })
    const shared = await tool(access, "get_bill", { billId })
    const page = await fetch(recordOn.data?.recordUrl || origin + "/record/missing")
    check(
      "share_record: link opens without login",
      /\/record\/[A-Za-z0-9_-]{32}$/.test(recordOn.data?.recordUrl || "") &&
        shared.data?.recordUrl === recordOn.data.recordUrl &&
        page.status === 200 &&
        /noindex/.test(page.headers.get("x-robots-tag") || (await page.text())),
    )
    const recordOff = await tool(access, "share_record", { billId, enabled: false })
    const closed = await fetch(recordOn.data.recordUrl)
    check(
      "share_record: turning it off removes the link",
      recordOff.data?.shared === false &&
        recordOff.data?.recordUrl === null &&
        closed.status === 404,
    )
  } else {
    check(
      "share_record: hidden until the record page ships",
      billWithRecord.data?.recordUrl === null,
    )
  }
  const pv3 = await tool(access, "preview_settlement", settleArgs)
  await tool(access, "confirm_settlement", { ...settleArgs, confirmCode: pv3.data?.confirmCode })
  const gs2 = await tool(access, "get_settlement", { billId })
  const firstPayment = gs2.data?.payments?.[0]
  const paid = await tool(access, "mark_paid", {
    billId,
    paymentId: firstPayment?.paymentId,
    paid: true,
  })
  const wrongBill = await tool(access, "mark_paid", {
    billId: created.data.billId === billId ? "00000000-0000-4000-8000-000000000000" : billId,
    paymentId: firstPayment?.paymentId,
    paid: true,
  })
  const unpaid = await tool(access, "mark_paid", {
    billId,
    paymentId: firstPayment?.paymentId,
    paid: false,
  })
  check(
    "mark_paid: marks and unmarks a payment of this bill only",
    gs2.data?.status === "confirmed" &&
      gs2.data?.payeeNote === "PayPay: mcp-smoke" &&
      paid.data?.isPaid === true &&
      paid.data?.amount === firstPayment.amount &&
      wrongBill.isError &&
      unpaid.data?.isPaid === false,
    { paid: paid.data },
  )
  // 複数人で店に払った場合の精算（二次会の会計で確かめる）
  const partyMembers = (await tool(access, "get_bill", { billId: afterPartyId })).data.members
  const pSelf = partyMembers.find(m => m.isSelf),
    pOthers = partyMembers.filter(m => !m.isSelf)
  const partyOrders = [{ itemName: "コース", unitPrice: 9000, quantity: 1 }]
  const partyPrep = await tool(access, "prepare_orders", {
    billId: afterPartyId,
    orders: partyOrders,
  })
  await tool(access, "commit_orders", {
    billId: afterPartyId,
    orders: partyOrders,
    confirmCode: partyPrep.data?.confirmCode,
  })
  const twoPayers = {
    billId: afterPartyId,
    payers: [
      { memberId: pSelf.memberId, amount: 7000 },
      { memberId: pOthers[0].memberId, amount: 2000 },
    ],
    splitMode: "equal",
    weights: [],
    exemptMemberId: null,
  }
  const multiPreview = await tool(access, "preview_settlement", twoPayers)
  const bothGiven = await tool(access, "preview_settlement", {
    ...twoPayers,
    payerMemberId: pSelf.memberId,
  })
  const wrongSum = await tool(access, "preview_settlement", {
    ...twoPayers,
    payers: [
      { memberId: pSelf.memberId, amount: 7000 },
      { memberId: pOthers[0].memberId, amount: 1000 },
    ],
  })
  const transferSum = (multiPreview.data?.transfers ?? []).reduce((n, t) => n + t.amount, 0)
  check(
    "preview_settlement: several payers net out into transfers",
    multiPreview.data?.payers?.length === 2 &&
      multiPreview.data.members.every(m => m.amount === 3000) &&
      transferSum === 4000 &&
      multiPreview.data.transfers.length === 2 &&
      bothGiven.isError &&
      wrongSum.isError,
    { transfers: multiPreview.data?.transfers },
  )
  const multiConfirm = await tool(access, "confirm_settlement", {
    ...twoPayers,
    confirmCode: multiPreview.data?.confirmCode,
  })
  const multiSettlement = await tool(access, "get_settlement", { billId: afterPartyId })
  check(
    "confirm_settlement: several payers are saved with their transfers",
    !multiConfirm.isError &&
      multiSettlement.data?.payers?.length === 2 &&
      multiSettlement.data.payments.length === 2 &&
      multiSettlement.data.payments.every(p => p.to),
    { payments: multiSettlement.data?.payments },
  )

  const extra = await tool(access, "add_members", { billId, displayNames: ["来ない人"] })
  const removed = await tool(access, "remove_member", {
    billId,
    memberId: extra.data.members[0].memberId,
  })
  const keepsOrders = await tool(access, "remove_member", { billId, memberId: tanaka.memberId })
  check(
    "remove_member: removes a member without orders, keeps one with orders",
    removed.data?.removed?.displayName === "来ない人" &&
      keepsOrders.isError &&
      keepsOrders.data?.code === "member_has_orders",
  )
  const afterPartyBill = await tool(access, "get_bill", { billId: afterParty.data?.billId })
  check(
    "create_bill: copies the earlier bill's members by name",
    afterParty.data?.copiedMembers === 2 &&
      afterPartyBill.data?.members?.length === 3 &&
      afterPartyBill.data.members
        .filter(m => m.isProxy)
        .map(m => m.displayName)
        .sort()
        .join() === ["佐藤", "田中"].sort().join(),
    { members: afterPartyBill.data?.members },
  )

  // 書き出し（テキストの表と Markdown）
  const exportCall = await rpc(access, "tools/call", { name: "export_bill", arguments: { billId } })
  const exported = exportCall.data.result ?? {}
  const exportText = exported.content?.[0]?.text ?? ""
  const listed = (await tool(access, "list_orders", { billId })).data
  const yen = n => `${Number(n).toLocaleString("ja-JP")}円`
  check(
    "export_bill: text tables with the same totals as list_orders, no JSON or ids",
    !exported.isError &&
      exported.structuredContent?.text === exportText &&
      exportText.includes("■ 各自の金額") &&
      exportText.includes("■ 注文（品ごと") &&
      exportText.includes(yen(listed.totals.totalAmount)) &&
      exportText.includes(yen(listed.totals.orderSubtotal)) &&
      !exportText.includes("{") &&
      !exportText.includes(billId) &&
      !exportText.includes(self.memberId),
    { head: exportText.slice(0, 400) },
  )
  const exportMd = await tool(access, "export_bill", {
    billId,
    format: "markdown",
    sections: ["members", "orders_by_item"],
  })
  check(
    "export_bill: markdown with only the requested sections",
    exportMd.data?.format === "markdown" &&
      exportMd.data.text.includes("## 各自の金額") &&
      exportMd.data.text.includes("| --- | ---: |") &&
      !exportMd.data.text.includes("## 送金") &&
      !exportMd.data.text.includes("## 合計"),
    { head: exportMd.data?.text?.slice(0, 300) },
  )

  // メニューの商品の修正と削除
  const menuNow = await tool(access, "get_menu", { billId })
  const firstItem = menuNow.data.categories[0].items[0]
  const itemEdited = await tool(access, "edit_menu_item", {
    billId,
    menuItemId: firstItem.menuItemId,
    unitPrice: firstItem.unitPrice + 20,
    category: "お酒",
  })
  const itemNothing = await tool(access, "edit_menu_item", {
    billId,
    menuItemId: firstItem.menuItemId,
  })
  check(
    "edit_menu_item: changes price and category, keeps the name",
    itemEdited.data?.after?.unitPrice === firstItem.unitPrice + 20 &&
      itemEdited.data.after.category === "お酒" &&
      itemEdited.data.after.name === firstItem.name &&
      itemNothing.data?.code === "invalid",
    itemEdited.data,
  )
  const itemDeleted = await tool(access, "delete_menu_item", {
    billId,
    menuItemId: firstItem.menuItemId,
  })
  const itemGone = await tool(access, "delete_menu_item", {
    billId,
    menuItemId: firstItem.menuItemId,
  })
  check(
    "delete_menu_item: removes one item, unknown afterwards",
    itemDeleted.data?.itemCount === menuNow.data.itemCount - 1 &&
      itemGone.data?.code === "unknown_menu_item",
    itemDeleted.data,
  )

  // 参加者の名前、会計名と日付、参加の締め切り
  const renamed = await tool(access, "rename_member", {
    billId,
    memberId: tanaka.memberId,
    displayName: "田中（太）",
  })
  const renamedBill = await tool(access, "get_bill", { billId })
  check(
    "rename_member: fixes a name-only member's name",
    renamed.data?.previousName === "田中" &&
      renamedBill.data.members.find(m => m.memberId === tanaka.memberId)?.displayName ===
        "田中（太）",
    renamed.data,
  )
  const info = await tool(access, "update_bill_info", {
    billId,
    name: `MCP検証 ${run} 忘年会`,
    eventDate: "2026-12-18",
  })
  const infoBad = await tool(access, "update_bill_info", { billId, eventDate: "2026-02-31" })
  check(
    "update_bill_info: renames the bill and changes the date, rejects an impossible date",
    info.data?.name === `MCP検証 ${run} 忘年会` &&
      info.data.eventDate === "2026-12-18" &&
      info.data.before?.eventDate === "2026-11-27" &&
      infoBad.isError,
    { info: info.data, bad: infoBad.data },
  )
  const locked = await tool(access, "set_join_lock", { billId, locked: true })
  const unlocked = await tool(access, "set_join_lock", { billId, locked: false })
  check(
    "set_join_lock: closes and reopens joining",
    locked.data?.isLocked === true &&
      unlocked.data?.isLocked === false &&
      typeof unlocked.data.autoLockAt === "string",
    { locked: locked.data, unlocked: unlocked.data },
  )

  // タクシーの割り勘を会計に保存する
  const keptTaxiArgs = {
    mode: "dropoff",
    meterFare: 4200,
    equalSurcharge: 600,
    stops: [
      { name: "駅", distanceFromStartKm: 3, dropCount: 1 },
      { name: "家", distanceFromStartKm: 7, dropCount: 2 },
    ],
  }
  const keptTaxiNone = await tool(access, "get_taxi_split", { billId })
  const keptTaxiCalc = await tool(access, "calculate_taxi", keptTaxiArgs)
  const keptTaxiSaved = await tool(access, "save_taxi_split", { billId, ...keptTaxiArgs })
  const keptTaxiRead = await tool(access, "get_taxi_split", { billId })
  check(
    "save_taxi_split: saves the same amounts calculate_taxi shows",
    keptTaxiNone.data?.saved === false &&
      keptTaxiSaved.data?.saved === true &&
      JSON.stringify(keptTaxiSaved.data.stops) === JSON.stringify(keptTaxiCalc.data.stops) &&
      keptTaxiRead.data?.saved === true &&
      JSON.stringify(keptTaxiRead.data.stops) === JSON.stringify(keptTaxiCalc.data.stops) &&
      keptTaxiRead.data.totalFare === 4800,
    { stops: keptTaxiRead.data?.stops },
  )

  // 参加者（幹事ではない）として連携した場合
  const otherConn = await connect(other)
  const otherToken = otherConn.tokens.access_token
  const outsider = await tool(otherToken, "get_bill", { billId })
  check("other user's bill is not readable before joining", outsider.isError)
  const [t] = await sql`select invite_token from tables where id = ${billId}`
  const [{ id: otherMemberId }] =
    await sql`insert into table_members (table_id, user_id, display_name) values (${billId}, ${other.id}, ${"参加者"}) returning id`
  const forOrganizer = await tool(otherToken, "prepare_orders", {
    billId,
    orders: [{ itemName: "幹事の分", unitPrice: 300, quantity: 1, memberId: self.memberId }],
  })
  check(
    "member can prepare an order in the organizer's name",
    !forOrganizer.isError &&
      typeof forOrganizer.data?.confirmCode === "string" &&
      forOrganizer.data.lines?.[0]?.memberId === self.memberId,
    forOrganizer.data,
  )
  const memberPreview = await tool(otherToken, "preview_settlement", {
    billId,
    payerMemberId: otherMemberId,
    splitMode: "equal",
    weights: [],
    exemptMemberId: otherMemberId,
  })
  check(
    "member preview has no confirmCode (organizer only)",
    !memberPreview.isError && memberPreview.data?.confirmCode === null,
  )
  const forged = await tool(otherToken, "confirm_settlement", {
    billId,
    payerMemberId: otherMemberId,
    splitMode: "equal",
    weights: [],
    exemptMemberId: otherMemberId,
    confirmCode: pv.data.confirmCode,
  })
  check("member cannot confirm a settlement", forged.isError)
  const memberSettings = await tool(otherToken, "preview_bill_settings", {
    billId,
    taxMode: "included",
    taxRate: 10,
    chargeUnitPrice: 0,
    coverUnitPrice: 0,
  })
  check(
    "member cannot change tax settings",
    memberSettings.isError && memberSettings.data?.code === "owner_only",
  )
  // 参加者は、ほかの人の名義の注文を登録・変更・削除できる
  const forOrganizerSaved = await tool(otherToken, "commit_orders", {
    billId,
    orders: [{ itemName: "幹事の分", unitPrice: 300, quantity: 1, memberId: self.memberId }],
    confirmCode: forOrganizer.data?.confirmCode,
  })
  const memberView = (await tool(otherToken, "list_orders", { billId })).data.orders
  const organizerOrder = memberView.find(o => o.itemName === "幹事の分")
  const memberEdit = await tool(otherToken, "update_order", {
    orderId: organizerOrder?.orderId,
    expectedUpdatedAt: organizerOrder?.updatedAt,
    unitPrice: 350,
    memberId: sato.memberId,
  })
  const memberDelete = await tool(otherToken, "delete_order", {
    orderId: organizerOrder?.orderId,
    expectedUpdatedAt: memberEdit.data?.updatedAt,
    expectedLineTotal: 350,
  })
  check(
    "member can add, change, move and delete an order in someone else's name",
    !forOrganizerSaved.isError &&
      organizerOrder?.canEdit === true &&
      memberEdit.data?.lineTotal === 350 &&
      memberEdit.data.memberId === sato.memberId &&
      memberDelete.data?.deleted === true,
    { edit: memberEdit.data, del: memberDelete.data },
  )
  const memberExport = await tool(otherToken, "export_bill", { billId, sections: ["members"] })
  const memberInfo = await tool(otherToken, "update_bill_info", { billId, name: "勝手な名前" })
  const memberLock = await tool(otherToken, "set_join_lock", { billId, locked: true })
  const memberArchive = await tool(otherToken, "archive_bill", { billId, archived: true })
  const memberRename = await tool(otherToken, "rename_member", {
    billId,
    memberId: self.memberId,
    displayName: "乗っ取り",
  })
  check(
    "member can export; bill name, lock, archive and others' names stay with the organizer",
    !memberExport.isError &&
      memberExport.data.text.includes("■ 各自の金額") &&
      memberInfo.data?.code === "owner_only" &&
      memberLock.data?.code === "owner_only" &&
      memberArchive.data?.code === "owner_only" &&
      memberRename.isError,
    {
      info: memberInfo.data,
      lock: memberLock.data,
      archive: memberArchive.data,
      rename: memberRename.data,
    },
  )
  // アーカイブすると参加者からは見えなくなり、幹事が戻せる
  const archived = await tool(access, "archive_bill", { billId, archived: true })
  const hidden = await tool(otherToken, "export_bill", { billId })
  const ownerStillSees = await tool(access, "export_bill", { billId, sections: ["summary"] })
  const frozen = await tool(access, "update_bill_info", { billId, name: "変更できないはず" })
  const restored = await tool(access, "archive_bill", { billId, archived: false })
  const visibleAgain = await tool(otherToken, "get_bill", { billId })
  check(
    "archive_bill: hides the bill from members, freezes it, and can be undone",
    archived.data?.isArchived === true &&
      hidden.isError &&
      !ownerStillSees.isError &&
      frozen.isError &&
      restored.data?.isArchived === false &&
      !visibleAgain.isError,
    { hidden: hidden.data, frozen: frozen.data },
  )
  // 別の人を幹事にして作る
  const handedArgs = {
    name: `MCP検証 ${run} 幹事は別の人`,
    eventDate: "2026-11-27",
    ownerMember: { billId, memberId: otherMemberId },
    idempotencyKey: `k4-${run}`,
  }
  const handed = await tool(access, "create_bill", handedArgs)
  const handedAgain = await tool(access, "create_bill", handedArgs)
  const handedId = handed.data?.billId
  const handedAsOther = await tool(otherToken, "get_bill", { billId: handedId })
  const handedAsCreator = await tool(access, "get_bill", { billId: handedId })
  check(
    "create_bill: another member becomes the organizer and the caller joins as a member",
    handed.data?.isOrganizer === false &&
      handed.data.organizer === "参加者" &&
      handedAgain.data?.replayed === true &&
      handedAgain.data.billId === handedId &&
      handedAsOther.data?.isOrganizer === true &&
      handedAsCreator.data?.isOrganizer === false &&
      handedAsCreator.data.members.length === 2,
    { handed: handed.data, members: handedAsCreator.data?.members },
  )
  const proxyOrganizer = await tool(access, "create_bill", {
    name: `MCP検証 ${run} 名前だけの幹事`,
    eventDate: "2026-11-27",
    ownerMember: { billId, memberId: tanaka.memberId },
    idempotencyKey: `k5-${run}`,
  })
  check(
    "create_bill: a name-only member cannot be made the organizer",
    proxyOrganizer.isError && proxyOrganizer.data?.code === "owner_needs_account",
    proxyOrganizer.data,
  )
  // 幹事の交代（プレビューの確認コードが要る）
  const creatorMember = handedAsOther.data.members.find(m => !m.isSelf)
  const transferArgs = { billId: handedId, newOwnerMemberId: creatorMember.memberId }
  const transferByMember = await tool(access, "preview_transfer_ownership", transferArgs)
  const transferToProxy = await tool(access, "preview_transfer_ownership", {
    billId,
    newOwnerMemberId: tanaka.memberId,
  })
  const transferPreview = await tool(otherToken, "preview_transfer_ownership", transferArgs)
  const transferBadCode = await tool(otherToken, "transfer_ownership", {
    ...transferArgs,
    confirmCode: "x".repeat(20),
  })
  const transferred = await tool(otherToken, "transfer_ownership", {
    ...transferArgs,
    confirmCode: transferPreview.data?.confirmCode,
  })
  const transferReused = await tool(otherToken, "transfer_ownership", {
    ...transferArgs,
    confirmCode: transferPreview.data?.confirmCode,
  })
  const afterTransfer = await tool(access, "get_bill", { billId: handedId })
  check(
    "transfer_ownership: organizer only, needs the preview code, moves the role",
    transferByMember.data?.code === "owner_only" &&
      transferToProxy.data?.code === "owner_needs_account" &&
      typeof transferPreview.data?.confirmCode === "string" &&
      transferPreview.data.newOrganizer === creatorMember.displayName &&
      transferBadCode.data?.code === "stale_preview" &&
      transferred.data?.organizer === creatorMember.displayName &&
      transferReused.data?.code === "owner_only" &&
      afterTransfer.data?.isOrganizer === true,
    { preview: transferPreview.data, transferred: transferred.data, reused: transferReused.data },
  )
  // 会計の削除（プレビューのあとに中身が変わると、古い確認コードは使えない）
  const deleteByMember = await tool(otherToken, "preview_delete_bill", { billId: handedId })
  const deletePreview = await tool(access, "preview_delete_bill", { billId: handedId })
  await tool(access, "add_members", { billId: handedId, displayNames: ["あとから来た人"] })
  const deleteStale = await tool(access, "delete_bill", {
    billId: handedId,
    confirmCode: deletePreview.data?.confirmCode,
  })
  const deletePreview2 = await tool(access, "preview_delete_bill", { billId: handedId })
  const deletedBill = await tool(access, "delete_bill", {
    billId: handedId,
    confirmCode: deletePreview2.data?.confirmCode,
  })
  const goneForOrganizer = await tool(access, "get_bill", { billId: handedId })
  const goneForMember = await tool(otherToken, "get_bill", { billId: handedId })
  const [stillThere] = await sql`select count(*)::int as n from tables where id = ${handedId}`
  check(
    "delete_bill: organizer only, needs a fresh preview code, removes the bill for everyone",
    deleteByMember.data?.code === "owner_only" &&
      deletePreview.data?.memberCount === 2 &&
      deleteStale.data?.code === "stale_preview" &&
      deletePreview2.data?.memberCount === 3 &&
      deletedBill.data?.deleted === true &&
      goneForOrganizer.isError &&
      goneForMember.isError &&
      stillThere.n === 0,
    { preview: deletePreview.data, stale: deleteStale.data, deleted: deletedBill.data },
  )
  void t

  // 読み取りだけの連携
  const ro = await connect(owner, "bills.read offline_access")
  check(
    "oauth: offline access allows refresh without adding tool permissions",
    !!ro.tokens.refresh_token && ro.tokens.scope === "bills.read offline_access",
  )
  const roList = await rpc(ro.tokens.access_token, "tools/list", {})
  check(
    "read-only scope exposes only read tools",
    (roList.data.result?.tools ?? []).every(x => x.annotations.readOnlyHint === true),
  )

  if (photosEnabled) {
    // A local fixture and two synthetic members without LINE accounts. No LINE request is made.
    const icon = (await readFile("public/icon-192.png")).toString("base64")
    const [image] =
      await sql`insert into line_images (user_id, mime_type, data, width, height, expires_at)
      values (${owner.id}, 'image/png', ${icon}, 192, 192, now() + interval '10 minutes') returning id`
    const imageId = image.id
    const readTools = roList.data.result.tools.map(t => t.name)
    const pending = await tool(ro.tokens.access_token, "list_line_images", {})
    const picture = await rpc(ro.tokens.access_token, "tools/call", {
      name: "get_line_image",
      arguments: { imageId },
    })
    check(
      "photos: read scope lists and retrieves own image, does not expose deletion",
      readTools.includes("list_line_images") &&
        readTools.includes("get_line_image") &&
        !readTools.includes("finish_line_image") &&
        pending.data?.images?.some(i => i.imageId === imageId) &&
        picture.data.result?.content?.some(i => i.type === "image" && i.data === icon),
    )
    const hiddenImage = await tool(otherToken, "get_line_image", { imageId })
    const untouched = await tool(otherToken, "finish_line_image", { imageId })
    check(
      "photos: another member cannot read or remove the image",
      hiddenImage.isError && untouched.data?.deleted === false,
    )
    const finished = await tool(access, "finish_line_image", { imageId })
    const after = await tool(access, "get_line_image", { imageId })
    check(
      "photos: finish removes only the owner's image without sending a notification",
      finished.data?.deleted === true && finished.data.notifiedOnLine === false && after.isError,
    )
  }

  // refresh token のローテーションと再利用の検知
  const r1 = await fetch(origin + "/api/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: conn.tokens.refresh_token,
      client_id: conn.client.client_id,
    }),
  })
  const r1b = await r1.json()
  const r2 = await fetch(origin + "/api/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: conn.tokens.refresh_token,
      client_id: conn.client.client_id,
    }),
  })
  const afterReuse = await rpc(r1b.access_token, "tools/list", {})
  check(
    "refresh rotates; reusing an old refresh token revokes the grant",
    r1.status === 200 && r2.status === 400 && afterReuse.status === 401,
  )

  // 設定画面からの解除
  const grants = await (
    await fetch(origin + "/api/oauth/grants", { headers: { Cookie: owner.cookie } })
  ).json()
  const [readOnlyGrant] =
    await sql`select id from oauth_grants where user_id = ${owner.id} and client_id = ${ro.client.client_id}`
  const target = grants.grants.find(g => g.id === readOnlyGrant?.id)
  check(
    "settings: active test client has no provider badge or private client fields",
    target?.active === true &&
      target.provider === null &&
      grants.grants.every(
        g => Object.keys(g).sort().join() === "active,createdAt,id,lastUsedAt,name,provider,scope",
      ),
  )
  const del = await fetch(origin + "/api/oauth/grants", {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Origin: origin, Cookie: owner.cookie },
    body: JSON.stringify({ grantId: target.id }),
  })
  check("settings: list and revoke a grant", grants.grants.length >= 1 && del.status === 200)
  check(
    "settings: grant revocation blocks subsequent MCP calls",
    (await rpc(ro.tokens.access_token, "tools/list", {})).status === 401,
  )
  const audit = await sql`select tool, outcome from mcp_audit_log where user_id = ${owner.id}`
  check(
    "audit log records tool calls without contents",
    audit.length > 10 && !JSON.stringify(audit).includes("生ビール"),
    { rows: audit.length },
  )
} catch (error) {
  check("unexpected error", false, { error: String(error?.stack || error).slice(0, 800) })
} finally {
  await mkdir(dirname(output), { recursive: true })
  await writeFile(
    output,
    JSON.stringify({ run, origin, takenAt: new Date().toISOString(), results }, null, 2),
  )
  await sql.end()
  const failed = results.filter(r => !r.passed)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  if (failed.length) process.exitCode = 1
}
