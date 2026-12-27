/* global URL, fetch, AbortSignal */
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdir, writeFile, readFile } from "node:fs/promises"
import { join } from "node:path"

const origin = process.env.REMEDIATION_URL || "http://127.0.0.1:3101"
const development = process.env.REMEDIATION_MODE === "development"
assert.equal(new URL(origin).hostname, "127.0.0.1", "Only a local preview is allowed")
const output = process.env.REMEDIATION_ARTIFACTS || ".artifacts/remediation/production"
await mkdir(output, { recursive: true })
const paths = ["/", "/calc", "/solo", "/group", "/taxi", "/menu", "/guide", "/guide/ai", "/contact"]
const results = []
const record = (name, passed, actual) => {
  results.push({ name, passed: !!passed, actual })
  console.log(`${passed ? "PASS" : "FAIL"} ${name}`)
}
const decode = text =>
  text.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#x27;", "'")
const attribute = (tag, name) =>
  decode(new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1] || "")
const tags = (html, tag) => html.match(new RegExp(`<${tag}\\b[^>]*>`, "g")) || []
const meta = (html, key) => {
  const tag = tags(html, "meta").find(
    t => attribute(t, "name") === key || attribute(t, "property") === key,
  )
  return tag ? attribute(tag, "content") : ""
}
const canonical = html => {
  const tag = tags(html, "link").find(t => attribute(t, "rel") === "canonical")
  return tag ? attribute(tag, "href") : ""
}
const normalizedUrl = url => {
  try {
    return new URL(url).href
  } catch {
    return ""
  }
}
const get = (path, headers) =>
  fetch(origin + path, { headers, redirect: "manual", signal: AbortSignal.timeout(45000) })
const titles = []
const assets = new Set()
const pageAssets = {}
const htmlHashes = {}
for (const path of paths) {
  const response = await get(path, { "User-Agent": "Googlebot" })
  const html = await response.text()
  const title = /<title>(.*?)<\/title>/s.exec(html)?.[1] || ""
  const h1 = html.match(/<h1\b/g) || []
  titles.push(title)
  htmlHashes[path] = createHash("sha256").update(html).digest("hex")
  await writeFile(
    join(output, `${path === "/" ? "home" : path.slice(1).replaceAll("/", "-")}.html`),
    html,
  )
  record(
    `${path}: initial HTML, title, description, one h1`,
    response.status === 200 && title && meta(html, "description") && h1.length === 1,
    { status: response.status, title, h1: h1.length },
  )
  record(
    `${path}: canonical and OG URL use the preview origin`,
    normalizedUrl(canonical(html)) === origin + path &&
      normalizedUrl(meta(html, "og:url")) === origin + path,
    { canonical: canonical(html), og: meta(html, "og:url") },
  )
  record(
    `${path}: public index policy`,
    !meta(html, "robots").includes("noindex") &&
      !response.headers.get("x-robots-tag")?.includes("noindex"),
    meta(html, "robots"),
  )
  record(
    `${path}: OG image and large X card`,
    meta(html, "og:image").startsWith(origin + "/opengraph-image") &&
      meta(html, "twitter:card") === "summary_large_image",
    meta(html, "og:image"),
  )
  const csp = response.headers.get("content-security-policy") || ""
  record(
    `${path}: ${development ? "development" : "production"} CSP and referrer protection`,
    csp.includes("'nonce-") &&
      (development || !csp.includes("unsafe-eval")) &&
      response.headers.get("referrer-policy") === "no-referrer",
    { csp, referrer: response.headers.get("referrer-policy") },
  )
  const scripts = tags(html, "script")
    .map(t => attribute(t, "src"))
    .filter(Boolean)
  record(
    `${path}: analytics absent before consent`,
    !scripts.some(src => /insights|analytics|vercel-scripts/.test(src)),
    scripts.length,
  )
  pageAssets[path] = [
    ...new Set(
      [...scripts, ...tags(html, "link").map(t => attribute(t, "href"))].filter(src =>
        src.startsWith("/_next/static/"),
      ),
    ),
  ]
  pageAssets[path].forEach(src => assets.add(src))
}
record("public page titles are unique", new Set(titles).size === paths.length, titles)
const assetSizes = {}
for (const asset of assets) {
  const response = await get(asset)
  const bytes = (await response.arrayBuffer()).byteLength
  assetSizes[asset] = bytes
  const type = response.headers.get("content-type") || ""
  record(
    `asset ${asset.split("/").at(-1)}`,
    response.status === 200 && bytes > 0 && !type.includes("text/html"),
    { status: response.status, bytes, type },
  )
}
for (const path of [
  "/privacy",
  "/auth/login",
  "/auth/error",
  "/group/create",
  "/solo/history",
  "/solo/audit-private",
]) {
  const response = await get(path)
  const html = await response.text()
  record(
    `${path}: noindex, no private canonical`,
    response.status === 200 &&
      meta(html, "robots").includes("noindex") &&
      !canonical(html) &&
      response.headers.get("x-robots-tag")?.includes("noindex"),
    {
      status: response.status,
      robots: meta(html, "robots"),
      googlebot: meta(html, "googlebot"),
      canonical: canonical(html),
    },
  )
}
const settings = await get("/settings")
const guestHome = await get("/", { cookie: "wm_guest_token=local-robots-check" })
const guestHomeHtml = await guestHome.text()
record(
  "home with a guest cookie stays out of search",
  guestHome.status === 200 &&
    meta(guestHomeHtml, "robots").includes("noindex") &&
    !canonical(guestHomeHtml) &&
    guestHome.headers.get("x-robots-tag")?.includes("noindex") &&
    guestHome.headers.get("cache-control")?.includes("no-store"),
  meta(guestHomeHtml, "robots"),
)
const guestGroup = await get("/group", { cookie: "wm_guest_token=local-robots-check" })
const guestGroupHtml = await guestGroup.text()
record(
  "group with a guest cookie stays out of search",
  guestGroup.status === 200 &&
    meta(guestGroupHtml, "robots").includes("noindex") &&
    !canonical(guestGroupHtml) &&
    guestGroup.headers.get("cache-control")?.includes("no-store"),
  meta(guestGroupHtml, "robots"),
)
record(
  "settings redirects with noindex",
  settings.status === 307 && settings.headers.get("x-robots-tag")?.includes("noindex"),
  settings.status,
)
for (const path of [
  "/api/orders",
  "/api/payments",
  "/api/table-members",
  "/api/tables",
  "/api/taxi-records",
]) {
  const response = await get(path)
  record(
    `${path}: anonymous denied and cache forbidden`,
    response.status === 401 && response.headers.get("cache-control")?.includes("no-store"),
    { status: response.status, cache: response.headers.get("cache-control") },
  )
}
const missing = await get("/audit-does-not-exist")
record("missing public route returns 404", missing.status === 404, missing.status)
const sitemap = await (await get("/sitemap.xml")).text()
const locations = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => decode(m[1]))
const sitemapPaths = paths
record(
  "sitemap lists public search destinations",
  JSON.stringify(locations.map(normalizedUrl).sort()) ===
    JSON.stringify(sitemapPaths.map(p => origin + p).sort()) && !sitemap.includes("<lastmod>"),
  locations,
)
const robots = await (await get("/robots.txt")).text()
record(
  "robots exposes noindex pages and points to local sitemap",
  robots.includes(`${origin}/sitemap.xml`) && !/Disallow: \/(?:group|auth|solo)/.test(robots),
  robots,
)
const manifest = await (await get("/manifest.json")).json()
record(
  "PWA starts at the public entry",
  manifest.start_url === "/" && !manifest.orientation,
  manifest,
)
for (const icon of manifest.icons) {
  const response = await get(icon.src)
  const buffer = Buffer.from(await response.arrayBuffer())
  record(
    `${icon.src}: actual PNG size`,
    response.status === 200 &&
      `${buffer.readUInt32BE(16)}x${buffer.readUInt32BE(20)}` === icon.sizes,
    buffer.length,
  )
}
const image = Buffer.from(await (await get("/opengraph-image")).arrayBuffer())
record(
  "OG PNG is 1200 × 630",
  image.readUInt32BE(16) === 1200 && image.readUInt32BE(20) === 630,
  image.length,
)
await writeFile(join(output, "opengraph.png"), image)
const offline = await (await get("/offline.html")).text()
record(
  "offline recovery needs no JavaScript",
  offline.includes('<a href="">もう一度開く</a>') && !offline.includes("onclick="),
  "HTML link",
)
if (!development) {
  const directory = process.env.WARIMESHI_BUILD_DIR || ".next"
  const prerender = JSON.parse(await readFile(join(directory, "prerender-manifest.json"), "utf8"))
  record(
    "build produced a real prerender manifest",
    prerender.version === 4 && !!prerender.routes["/opengraph-image"],
    Object.keys(prerender.routes),
  )
}
await writeFile(
  join(output, "pages.json"),
  JSON.stringify(
    {
      time: new Date().toISOString(),
      origin,
      mode: `${development ? "development" : "production preview"}; no interactive browser`,
      results,
      htmlHashes,
      pageAssets,
      assetSizes,
      initialAssetBytes: Object.fromEntries(
        paths.map(p => [p, pageAssets[p].reduce((sum, asset) => sum + assetSizes[asset], 0)]),
      ),
    },
    null,
    2,
  ) + "\n",
)
assert.ok(
  results.every(r => r.passed),
  "Page checks failed",
)
