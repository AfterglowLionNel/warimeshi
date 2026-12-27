import { readFile } from "node:fs/promises"
import { join } from "node:path"
import assert from "node:assert/strict"
const directory = process.env.WARIMESHI_BUILD_DIR || ".next"
const manifest = JSON.parse(await readFile(join(directory, "prerender-manifest.json"), "utf8"))
assert.equal(manifest.version, 4)
assert.ok(Object.keys(manifest.routes).length > 0, "A real prerender manifest is required")
assert.ok(
  manifest.preview.previewModeId &&
    manifest.preview.previewModeSigningKey &&
    manifest.preview.previewModeEncryptionKey,
)
assert.ok((await readFile(join(directory, "BUILD_ID"), "utf8")).trim())
console.log("Production build manifests verified")
