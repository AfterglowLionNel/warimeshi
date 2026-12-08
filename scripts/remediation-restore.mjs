// Local synthetic data only; restores into a new database without --clean or deletion.
import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { URL } from "node:url"
import { execFileSync } from "node:child_process"
import postgres from "postgres"

process.loadEnvFile(".env.local")
const source = new URL(process.env.DATABASE_URL)
assert.equal(source.hostname, "127.0.0.1")
assert.equal(source.port, "55439")
assert.equal(source.pathname, "/warimeshi_dev")
const output = resolve(process.env.REMEDIATION_ARTIFACTS || ".artifacts/remediation")
await mkdir(output, { recursive: true })
const run = randomUUID().slice(0, 8)
const target = `wm_restore_${run}`
const backup = `/tmp/wm_restore_${run}.dump`
const container = "warimeshi-dev-20260909"
const docker = args => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
const snapshot = async url => {
  const sql = postgres(url, { max: 1 })
  try {
    const tables = await sql`select tablename from pg_tables where schemaname='public' order by tablename`
    const result = {}
    for (const { tablename } of tables) {
      assert.match(tablename, /^[a-z_]+$/)
      const rows = await sql.unsafe(`select to_jsonb(t)::text as row from "${tablename}" t order by 1`)
      result[tablename] = { count: rows.length, sha256: createHash("sha256").update(rows.map(r => r.row).join("\n")).digest("hex") }
    }
    return result
  } finally { await sql.end() }
}
// Run when HTTP fixture writers are idle. A changing source causes a mismatch, not a false pass.
const before = await snapshot(source.href)
docker(["exec", container, "pg_dump", "-U", "warimeshi_dev", "-d", "warimeshi_dev", "-Fc", "-f", backup])
docker(["exec", container, "createdb", "-U", "warimeshi_dev", target])
docker(["exec", container, "pg_restore", "-U", "warimeshi_dev", "-d", target, "--exit-on-error", backup])
const restoredUrl = new URL(source); restoredUrl.pathname = "/" + target
const after = await snapshot(restoredUrl.href)
assert.deepEqual(after, before)
const dumpFile = join(output, "dev-populated-current.dump")
docker(["cp", `${container}:${backup}`, dumpFile])
const sha256 = createHash("sha256").update(await readFile(dumpFile)).digest("hex")
await writeFile(join(output, "restore-current.json"), JSON.stringify({ time: new Date().toISOString(), production: false, container, sourceDatabase: "warimeshi_dev", restoredDatabase: target, backupSha256: sha256, backupTracked: false, before, after, passed: true }, null, 2) + "\n")
console.log(`PASS: ${Object.keys(before).length} tables restored to a new isolated database; IDs, values and timestamps match`)
