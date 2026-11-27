// ロゴの正本（assets/warimeshi.svg と、小さい寸法用の assets/warimeshi-16.svg）から、
// 画面とホーム画面で使う画像を書き出す。
/* global URL */
import { readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const sharp = createRequire(require.resolve("next/package.json"))("sharp")
const asset = (name) => new URL(`../assets/${name}`, import.meta.url)
const out = (name) => new URL(`../public/${name}`, import.meta.url)

const logo = await readFile(asset("warimeshi.svg"), "utf8")
const small = await readFile(asset("warimeshi-16.svg"), "utf8")
// タブのアイコンは角丸のまま使う。
await writeFile(out("icon.svg"), logo)

// ホーム画面のアイコンは OS が角を切り抜くので、地の色を端まで広げ、絵を中央の安全な範囲（80%）に収める。
const background = logo.match(/<rect width="512" height="512" rx="112" fill="(#[0-9A-Fa-f]{6})"\/>/)
if (!background) throw new Error("assets/warimeshi.svg の地の四角が見つかりません")
const mark = logo.slice(logo.indexOf(background[0]) + background[0].length, logo.lastIndexOf("</svg>"))
const fullBleed = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" fill="${background[1]}"/><g transform="translate(256 256) scale(0.84) translate(-256 -256)">${mark}</g></svg>`

for (const [file, size] of [["apple-touch-icon.png", 180], ["apple-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]]) {
  await writeFile(out(file), await sharp(Buffer.from(fullBleed)).resize(size, size).png().toBuffer())
}
// 32px は、線を太くした小さい寸法用の絵から作る（共有の画像の見出しなどで使う）。
for (const file of ["icon-light-32x32.png", "icon-dark-32x32.png"]) {
  await writeFile(out(file), await sharp(Buffer.from(small), { density: 288 }).resize(32, 32).png().toBuffer())
}
console.log("Exported icon.svg and six PNG icons from assets/warimeshi.svg")
