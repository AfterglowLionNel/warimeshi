/* global URL, fetch, AbortSignal, performance */
// Run against this checkout's standalone build and the synthetic development DB only.
// The relay lives inside this test. No database process, network setting or other server is changed.
import assert from "node:assert/strict"
import { once } from "node:events"
import { access } from "node:fs/promises"
import net from "node:net"
import { resolve } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { pathToFileURL } from "node:url"

const host = "127.0.0.1"
const dbPort = 55439
const silent = new Set()
let opened = 0
let forward = false
const relay = net.createServer(socket => {
  socket.on("error", () => socket.destroy())
  if (!forward) {
    // Accept the TCP connection without completing the database handshake.
    opened++
    silent.add(socket)
    socket.once("close", () => silent.delete(socket))
    return
  }
  const db = net.createConnection(dbPort, host)
  db.on("error", () => socket.destroy())
  socket.once("close", () => db.destroy())
  db.once("close", () => socket.destroy())
  db.pipe(socket).pipe(db)
})

async function listen(server) {
  server.listen(0, host)
  await once(server, "listening")
  return server.address().port
}

async function check() {
  process.loadEnvFile(".env.local")
  const db = new URL(process.env.DATABASE_URL)
  assert.match(db.protocol, /^postgres(ql)?:$/)
  assert.equal(db.host, `${host}:${dbPort}`)
  assert.equal(db.pathname, "/warimeshi_dev")
  for (const key of db.searchParams.keys())
    assert.ok(!/^(host|port|database|dbname|path)$/i.test(key))

  const directory = process.env.WARIMESHI_BUILD_DIR || ".next"
  assert.match(directory, /^\.next(?:-[a-z0-9-]+)?$/)
  const server = resolve(directory, "standalone", "server.js")
  await access(server)
  const probe = net.createServer()
  const port = await listen(probe)
  const origin = `http://${host}:${port}`
  db.port = String(await listen(relay))
  await new Promise(done => probe.close(done))
  Object.assign(process.env, {
    PORT: String(port),
    HOSTNAME: host,
    AUTH_URL: origin,
    NEXT_PUBLIC_SITE_URL: origin,
    DATABASE_URL: db.href,
    DB_POOL_MAX: "3",
    NEXT_TELEMETRY_DISABLED: "1",
  })
  await import(pathToFileURL(server).href)
  for (let i = 0; ; i++) {
    const socket = net.createConnection(port, host)
    try {
      await once(socket, "connect")
      break
    } catch (error) {
      if (i >= 50 || error.code !== "ECONNREFUSED") throw error
      await delay(100)
    } finally {
      socket.destroy()
    }
  }

  async function measure() {
    const start = performance.now()
    const result = await fetch(origin + "/api/health", {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    })
    const body = await result.text()
    assert.match(result.headers.get("cache-control") || "", /no-store/)
    assert.ok(result.status === 200 || result.status === 503)
    if (result.status === 503) assert.equal(result.headers.get("retry-after"), "2")
    assert.equal(body, result.status === 200 ? "healthy\n" : "unhealthy\n")
    return { status: result.status, ms: Math.round(performance.now() - start) }
  }

  const first = await Promise.all(Array.from({ length: 24 }, measure))
  const retry = await Promise.all(Array.from({ length: 8 }, measure))
  assert.ok([...first, ...retry].every(r => r.status === 503))
  assert.equal(opened, 1, "Health checks must share the outstanding DB query")
  const start = performance.now()
  forward = true
  for (const socket of silent) socket.destroy()
  for (let i = 0; i < 25; i++) {
    await delay(250)
    if ((await measure()).status === 200)
      return {
        first: first.length,
        retry: retry.length,
        opened,
        firstFastest: Math.min(...first.map(r => r.ms)),
        firstSlowest: Math.max(...first.map(r => r.ms)),
        retrySlowest: Math.max(...retry.map(r => r.ms)),
        recoveredMs: Math.round(performance.now() - start),
      }
  }
  throw new Error("The local health check did not recover")
}

// The standalone entry owns this process's listener. Exiting also closes both test-only sockets.
try {
  const stats = await check()
  console.log("PASS local database outage and recovery", JSON.stringify(stats))
  process.exit(0)
} catch (error) {
  console.error(
    "Readiness check failed",
    error.name,
    error.code || "",
    error.stack
      ?.split("\n")
      .find(line => line.includes("remediation-readiness.mjs"))
      ?.trim(),
  )
  process.exit(1)
}
