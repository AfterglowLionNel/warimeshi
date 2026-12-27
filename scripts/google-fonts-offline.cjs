/* eslint-disable @typescript-eslint/no-require-imports */
/* global process, URL, module, require */
// ビルドで next/font/google が使う CSS とフォントのファイルを、1件ずつ順に取得して手元に置く。
// Next はフォントのファイルを約300件同時に取りに行き、同時接続に弱い回線では一部がタイムアウトしてビルドが止まる。
// 使い方: NEXT_FONT_GOOGLE_MOCKED_RESPONSES=$PWD/scripts/google-fonts-offline.cjs pnpm build
// Next は mockFile[url] で CSS を読み、"/" で始まる url() はそのファイルを読む（Linux 専用）。
// 取得するのは Next 自身が使う User-Agent で返る CSS とファイルなので、ビルドの結果は直接取得したときと同じになる。
const { execFileSync } = require("node:child_process")
const { createHash } = require("node:crypto")
const fs = require("node:fs")
const path = require("node:path")

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/104.0.0.0 Safari/537.36"
const dir = process.env.GOOGLE_FONTS_CACHE || path.join(process.cwd(), ".font-cache")
fs.mkdirSync(dir, { recursive: true })

function download(url, file) {
  if (fs.existsSync(file)) return
  const tmp = `${file}.${process.pid}.tmp`
  execFileSync("curl", [
    "--fail",
    "--silent",
    "--show-error",
    "--retry",
    "5",
    "--retry-all-errors",
    "--max-time",
    "60",
    "-A",
    UA,
    "-o",
    tmp,
    url,
  ])
  fs.renameSync(tmp, file)
}

function css(url) {
  if (!url.startsWith("https://fonts.googleapis.com/"))
    throw new Error(`Unexpected font URL: ${url}`)
  const key = createHash("sha256").update(url).digest("hex").slice(0, 24)
  const cssFile = path.join(dir, `${key}.css`)
  download(url, cssFile)
  return fs
    .readFileSync(cssFile, "utf8")
    .replace(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g, (_, fontUrl) => {
      const file = path.join(
        dir,
        createHash("sha256").update(fontUrl).digest("hex").slice(0, 32) +
          path.extname(new URL(fontUrl).pathname),
      )
      download(fontUrl, file)
      return `url(${file})`
    })
}

module.exports = new Proxy(
  {},
  { get: (_, url) => (typeof url === "string" ? css(url) : undefined) },
)
