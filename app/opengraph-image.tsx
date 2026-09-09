import { ImageResponse } from "next/og"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

export const runtime = "nodejs"
export const dynamic = "force-static"
export const alt = "warimeshi — お会計のあとも、気持ちよく。割り勘の計算・注文の記録・グループ共有"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default async function Image() {
  const [font, icon] = await Promise.all([
    readFile(join(process.cwd(), "assets/fonts/WarimeshiOG.ttf")),
    readFile(join(process.cwd(), "public/icon.svg")),
  ])
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: "#FAFAF7", color: "#1A1A1A", padding: 64, fontFamily: "WarimeshiOG" }}>
      <div style={{ display: "flex", flexDirection: "column", width: 665, justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 38 }}>
          {/* ImageResponse embeds the SVG; this is not a browser image request. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/svg+xml;base64,${icon.toString("base64")}`} width={64} height={64} alt="" />
          <span>warimeshi</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 58, lineHeight: 1.5 }}>
          <span>お会計のあとも、</span><span>気持ちよく。</span>
        </div>
        <span style={{ fontSize: 25, color: "#68655F" }}>計算・注文の記録・グループ共有</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", width: 355, marginLeft: 44, padding: 32, background: "white", borderTop: "8px solid #A93E2A", justifyContent: "space-between" }}>
        <span style={{ color: "#68655F", fontSize: 22 }}>計算例</span>
        <div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: 22 }}>合計</span><span style={{ fontSize: 57 }}>3,200円</span></div>
        <span style={{ fontSize: 24 }}>3人で分ける</span>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 30, color: "#A93E2A", lineHeight: 1.5 }}><span>1,067円</span><span>1,067円</span><span>1,066円</span></div>
      </div>
    </div>, { ...size, fonts: [{ name: "WarimeshiOG", data: font, weight: 400, style: "normal" }] },
  )
}
