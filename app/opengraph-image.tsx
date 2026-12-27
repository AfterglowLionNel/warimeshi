import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { ImageResponse } from "next/og"
import { BrandMark } from "@/components/layout/brand-mark"
import { TaxiArt } from "@/components/layout/illustrations"

export const alt = "warimeshi　注文の記録と割り勘"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

// The small local Japanese subset is enough for the fixed example below.
// Keep the image independent of remote font servers and personal table data.
export default async function Image() {
  const font = await readFile(join(process.cwd(), "assets/fonts/WarimeshiOG.ttf"))
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width: "100%",
        height: "100%",
        padding: "60px 76px",
        background: "#fffefa",
        color: "#29261f",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            fontSize: 86,
            fontWeight: 700,
            WebkitTextStroke: "3px #29261f",
            letterSpacing: "-3px",
          }}
        >
          <BrandMark size={104} />
          <span style={{ marginLeft: 24, paddingBottom: 6 }}>warimeshi</span>
        </div>
        <div
          style={{
            fontFamily: "WarimeshiOG",
            fontSize: 56,
            marginTop: 26,
            WebkitTextStroke: "1px #29261f",
          }}
        >
          注文の記録と割り勘
        </div>
        <div style={{ display: "flex", marginTop: 42, width: 410, height: 188 }}>
          <TaxiArt width={410} />
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          width: 420,
          padding: "42px 42px 56px",
          background: "#fff2d5",
          borderRadius: "18px 18px 0 0",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            width: "100%",
            fontFamily: "WarimeshiOG",
            fontSize: 34,
          }}
        >
          <span>合計</span>
          <span>4人</span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            fontSize: 70,
            fontWeight: 700,
            WebkitTextStroke: "2px #29261f",
          }}
        >
          6,800
          <span style={{ fontFamily: "WarimeshiOG", fontSize: 40, marginLeft: 8, top: -10 }}>
            円
          </span>
        </div>
        <div
          style={{
            fontSize: 34,
            fontFamily: "WarimeshiOG",
            width: "100%",
            borderTop: "2px dashed #bd9452",
            marginTop: 30,
            paddingTop: 26,
          }}
        >
          1人あたり
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            fontSize: 94,
            fontWeight: 700,
            color: "#ad391f",
            WebkitTextStroke: "3px #ad391f",
          }}
        >
          1,700
          <span style={{ fontFamily: "WarimeshiOG", fontSize: 40, marginLeft: 8, top: -16 }}>
            円
          </span>
        </div>
        <div style={{ display: "flex", width: 420, position: "absolute", bottom: -15, left: 0 }}>
          <svg width="420" height="17" viewBox="0 0 420 17">
            <path d={"M0 0h420v2" + "l-15 15-15-15".repeat(14) + "Z"} fill="#fff2d5" />
          </svg>
        </div>
      </div>
    </div>,
    { ...size, fonts: [{ name: "WarimeshiOG", data: font, weight: 400, style: "normal" }] },
  )
}
