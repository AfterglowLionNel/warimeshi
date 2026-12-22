/* global URL, URLSearchParams, fetch, AbortSignal */
// Anonymous local requests only. Never follow an authorization URL or print its query.
import assert from "node:assert/strict"

const origin = process.env.REMEDIATION_URL || "http://127.0.0.1:3100"
const base = new URL(origin)
const required = new Set(process.argv.slice(2))
for (const name of required) assert.ok(["google", "line"].includes(name), "Usage: pnpm test:login [google] [line]")
assert.ok(base.protocol === "http:" && base.hostname === "127.0.0.1" && base.origin === origin,
  "Only a local preview origin is allowed")
const request = (path, options) => fetch(origin + path, {
  ...options, signal: AbortSignal.timeout(30000), redirect: "manual",
})

const providersResponse = await request("/api/auth/providers")
assert.equal(providersResponse.status, 200)
const providers = await providersResponse.json()
const page = await request("/auth/login")
assert.equal(page.status, 200)
const html = await page.text()

for (const [id, host] of [["google", "accounts.google.com"], ["line", "access.line.me"]]) {
  const path = "/api/auth/signin/" + id
  const configured = Object.hasOwn(providers, id)
  assert.equal(html.includes('action="' + path + '"'), configured, id + ": form and server disagree")
  const csrf = await request("/api/auth/csrf")
  assert.equal(csrf.status, 200)
  const { csrfToken } = await csrf.json()
  const cookie = csrf.headers.getSetCookie().map(header => header.split(";")[0]).join("; ")
  assert.ok(csrfToken && cookie, "Missing CSRF challenge")
  const result = await request(path, {
    method: "POST", headers: { cookie, origin }, body: new URLSearchParams({ csrfToken, callbackUrl: "/group" }),
  })
  assert.equal(result.status, 302)
  const location = result.headers.get("location")
  assert.ok(location, id + ": missing redirect")
  const target = new URL(location, origin)
  if (configured) {
    const clientId = target.searchParams.get("client_id")
    assert.ok(clientId && !/^(?:undefined|null|your-|build-only-)/i.test(clientId), id + ": missing client ID")
    assert.ok(!target.searchParams.has("client_secret"), id + ": secret in URL")
    assert.ok(target.origin === "https://" + host, id + ": unexpected provider")
    assert.ok(target.searchParams.get("redirect_uri") === origin + "/api/auth/callback/" + id, id + ": wrong callback origin")
    assert.ok(target.searchParams.has(id === "google" ? "code_challenge" : "state"), id + ": missing login check")
    console.log("PASS", id, "sign-in starts with the expected local origin. No provider login attempted.")
  } else {
    assert.ok(!required.has(id), id + ": required provider is not configured")
    assert.ok(target.origin === origin, id + ": unconfigured provider redirected off-site")
    const legacy = await request("/api/auth/oauth", {
      method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ provider: id }),
    })
    assert.equal(legacy.status, 503)
    console.log("PASS", id, "unconfigured. No sign-in form or off-site redirect.")
  }
}
