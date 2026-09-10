// Raster exports use the same reviewed SVG as the application header.
/* global URL */
import { readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const sharp = createRequire(require.resolve("next/package.json"))("sharp")
const svg = await readFile(new URL("../assets/warimeshi.svg", import.meta.url))
await writeFile(new URL("../public/icon.svg", import.meta.url), svg)
for (const [file, size] of [["icon-light-32x32.png", 32], ["icon-dark-32x32.png", 32], ["apple-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]]) {
  await writeFile(new URL(`../public/${file}`, import.meta.url), await sharp(svg).resize(size, size).flatten({ background: "#FFFBF5" }).png().toBuffer())
}
console.log("Exported five icons from public/icon.svg")
