import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { FeatureStrips } from "@/components/landing/feature-strips"

const links = [
  ...renderToStaticMarkup(createElement(FeatureStrips)).matchAll(/<a([^>]*)>(.*?)<\/a>/g),
].map(([, attributes, content]) => ({
  label: attributes.match(/aria-label="([^"]*)"/)?.[1],
  text: content.replace(/<[^>]+>/g, ""),
  combined: content.includes("<span><span>"),
}))

describe("ホームのできること", () => {
  it("横に並べた文字がある短冊にも、見えている言葉と同じ読み上げ用の名前がある", () => {
    expect(links).toHaveLength(6)
    expect(links.filter(link => link.combined).map(link => link.label)).toEqual(["AIで注文を登録"])
    for (const link of links) expect(link.label ?? link.text).toBe(link.text)
  })
})
