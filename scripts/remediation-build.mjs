// Inspect emitted production files. This does not start a server or replace browser verification.
import assert from "node:assert/strict"
import { readdir, readFile, mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { createHash } from "node:crypto"
import { gzipSync, brotliCompressSync } from "node:zlib"

process.loadEnvFile(".env.local")
const output = process.env.REMEDIATION_ARTIFACTS || ".artifacts/remediation"
await mkdir(output, { recursive: true })
const walk = async path => (await Promise.all((await readdir(path, { withFileTypes: true })).map(item => item.isDirectory() ? walk(join(path, item.name)) : [join(path, item.name)]))).flat()
const files = await walk(".next/static")
const secrets = ["AUTH_SECRET", "INVITE_PASSWORD_SECRET", "DATABASE_URL", "AUTH_GOOGLE_SECRET", "AUTH_LINE_SECRET", "UPSTASH_REDIS_REST_TOKEN"].filter(key => process.env[key]?.length >= 12)
const exposed = []
const sizes = { javascript: { files: 0, raw: 0, gzip: 0, brotli: 0 }, css: { files: 0, raw: 0, gzip: 0, brotli: 0 }, fonts: { files: 0, raw: 0 } }
const hashes = {}
for (const file of files) {
  const bytes = await readFile(file)
  hashes[file.replaceAll("\\", "/")] = createHash("sha256").update(bytes).digest("hex")
  for (const key of secrets) if (bytes.includes(Buffer.from(process.env[key]))) exposed.push({ file, key })
  const kind = file.endsWith(".js") ? "javascript" : file.endsWith(".css") ? "css" : /\.(woff2?|ttf)$/.test(file) ? "fonts" : null
  if (kind) { sizes[kind].files++; sizes[kind].raw += bytes.length; if (kind !== "fonts") { sizes[kind].gzip += gzipSync(bytes).length; sizes[kind].brotli += brotliCompressSync(bytes).length } }
}
const maps = files.filter(file => file.endsWith(".map"))
const prerender = JSON.parse(await readFile(".next/prerender-manifest.json", "utf8"))
const fonts = JSON.parse(await readFile(".next/server/next-font-manifest.json", "utf8"))
const report = { time: new Date().toISOString(), mode: "production build artifact inspection; server not started", buildId: (await readFile(".next/BUILD_ID", "utf8")).trim(), checkedSecretNames: secrets, exposed, browserSourceMaps: maps, sizes, sizeScope: "All emitted assets, including async imports; not a route transfer or Web Vitals measurement", preloadedFonts: [...new Set(Object.values(fonts.app).flat())], prerenderedRoutes: Object.keys(prerender.routes), hashes }
await writeFile(join(output, "build-artifacts.json"), JSON.stringify(report, null, 2) + "\n")
assert.equal(exposed.length, 0, "A private configuration value is in a public build artifact")
assert.equal(maps.length, 0, "Unexpected public browser source maps")
assert.ok(prerender.routes["/opengraph-image"], "A real Next.js prerender manifest is required")
console.log("PASS: production manifests, private configuration absent from public assets, no public source maps")
