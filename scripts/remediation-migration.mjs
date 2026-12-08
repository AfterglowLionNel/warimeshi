// Synthetic migration rehearsal only. Creates isolated databases; never drops one.
import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { readFile, writeFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { URL } from "node:url"
import postgres from "postgres"

process.loadEnvFile(".env.local")
const source = new URL(process.env.DATABASE_URL)
assert.equal(source.hostname, "127.0.0.1")
assert.equal(source.port, "55439")
assert.equal(source.pathname, "/warimeshi_dev")
const output = process.env.REMEDIATION_ARTIFACTS || ".artifacts/remediation"
await mkdir(output, { recursive: true })
const run = randomUUID().slice(0, 8)
const admin = postgres(source.href, { max: 1 })
const baseFiles = ["0000_add_guest_and_lock_fields", "0001_neat_the_spike", "0002_lush_rattler"]
const statements = async file => (await readFile(`lib/db/migrations/${file}.sql`, "utf8")).split("--> statement-breakpoint").map(s => s.trim()).filter(Boolean)
const baseline = (await Promise.all(baseFiles.map(statements))).flat()
const migration = await statements("0003_remediation_integrity")
const apply = (sql, parts) => sql.begin(async tx => { for (const part of parts) await tx.unsafe(part) })
const snapshot = async sql => {
  const result = {}
  for (const table of ["users", "tables", "table_members", "orders", "payments"]) {
    const rows = await sql.unsafe(`select * from ${table} order by id`)
    result[table] = { count: rows.length, sha256: createHash("sha256").update(JSON.stringify(rows)).digest("hex") }
  }
  return result
}
const results = []
try {
  for (const kind of ["valid", "members", "payments"]) {
    const duplicate = kind !== "valid"
    const name = `wm_migration_${run}_${kind}`
    await admin.unsafe(`create database "${name}"`)
    const url = new URL(source); url.pathname = "/" + name
    const sql = postgres(url.href, { max: 1 })
    try {
      await apply(sql, baseline)
      const owner = randomUUID(), member = randomUUID(), table = randomUUID(), payer = randomUUID(), from = randomUUID()
      await sql`insert into users (id,nickname) values (${owner},'検証幹事'),(${member},'検証参加者')`
      await sql`insert into tables (id,owner_user_id,name,event_date,invite_token) values (${table},${owner},'移行リハーサル','2026-09-09',${randomUUID()})`
      await sql`insert into table_members (id,table_id,user_id,display_name,is_master) values (${payer},${table},${owner},'幹事',true),(${from},${table},${member},'参加者',false)`
      await sql`insert into orders (table_id,member_id,created_by_user_id,unit_price,quantity,line_total) values (${table},${payer},${owner},3200,1,3200)`
      await sql`insert into payments (table_id,from_member_id,to_member_id,amount,is_paid,paid_at,split_mode) values (${table},${from},${payer},1600,true,'2026-09-09T00:00:00Z','equal')`
      if (kind === "members") await sql`insert into table_members (table_id,user_id,display_name) values (${table},${member},'重複検証')`
      if (kind === "payments") await sql`insert into payments (table_id,from_member_id,to_member_id,amount,split_mode) values (${table},${from},${payer},1600,'equal')`
      const before = await snapshot(sql)
      let code = null
      try { await apply(sql, migration) } catch (error) { code = error.code }
      const after = await snapshot(sql)
      const [{ ledger }] = await sql`select to_regclass('public.order_requests')::text as ledger`
      assert.deepEqual(after, before, "Existing IDs, amounts and paid timestamps must not change")
      if (duplicate) { assert.equal(code, "P0001"); assert.equal(ledger, null) }
      else {
        assert.equal(code, null); assert.equal(ledger, "order_requests")
        let uniqueCode = null
        try { await sql`insert into table_members (table_id,user_id,display_name) values (${table},${member},'再登録検証')` } catch (error) { uniqueCode = error.code }
        assert.equal(uniqueCode, "23505")
      }
      results.push({ database: name, case: duplicate ? "duplicate baseline rejected with full rollback" : "valid baseline migrated with unchanged records", passed: true, migrationErrorCode: code, before, after, ledger })
    } finally { await sql.end() }
  }
} finally {
  await admin.end()
  await writeFile(join(output, "migration.json"), JSON.stringify({ time: new Date().toISOString(), run, production: false, results }, null, 2) + "\n")
}
assert.equal(results.length, 3)
console.log("PASS: valid baseline migration, duplicate rejection/rollback, uniqueness, paid record preservation")
