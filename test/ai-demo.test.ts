import { createElement, type ReactElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { CheckScreen, OrderScreen } from "@/app/guide/ai/demo/chat"
import { ConnectionScreen } from "@/app/guide/ai/demo/connection"
import { pointerPath } from "@/app/guide/ai/demo/path"
import { checkScenes, checkText, connectionScenes, orderScenes } from "@/app/guide/ai/demo/scenes"
import {
  enter,
  film,
  paste,
  scene,
  type Beat,
  type Chapter,
  type Shot,
} from "@/app/guide/ai/demo/script"
import { typing } from "@/app/guide/ai/demo/typing"
import { endpoint, type Provider } from "@/lib/ai-setup"

type Demo = {
  name: string
  chapters: Chapter[]
  screen: (shot: Shot) => ReactElement
  /** 最後まで再生したときに、入力欄に残る文字と、チャットで送った文 */
  entered?: Record<string, string>
  sent?: string[]
}

const connection = (
  app: Provider,
  manual: boolean,
  entered: Record<string, string> = {},
): Demo => ({
  name: `${app}に追加する${manual ? "（URLを貼り付ける）" : ""}`,
  chapters: connectionScenes(app, manual),
  screen: shot => createElement(ConnectionScreen, { app, manual, shot }),
  entered,
})
const check = (app: Provider): Demo => ({
  name: `${app}で接続を試す`,
  chapters: checkScenes(app),
  screen: shot => createElement(CheckScreen, { app, shot }),
  entered: { message: "" },
  sent: [checkText],
})
const order = (kind: "receipt" | "talk", request: string): Demo => ({
  name: `注文が反映されるまで（${kind}）`,
  chapters: orderScenes(kind),
  screen: shot => createElement(OrderScreen, { shot }),
  entered: { message: "" },
  sent: [request, "この内容で登録して。"],
})
const demos = [
  connection("ChatGPT", false, { name: "warimeshi", url: endpoint }),
  connection("Claude", false),
  connection("Claude", true, { url: endpoint }),
  check("ChatGPT"),
  check("Claude"),
  order("receipt", "レシートの焼きおにぎりはみなと、だし巻き卵はあおい。登録前に内訳を見せて。"),
  order("talk", "みなとに300円の焼きおにぎりを2個。あおいに650円のだし巻き卵を1つ。合計は？"),
]

/** 入力欄に表示されている文字。入力欄が画面にないときは undefined。 */
const shown = (markup: string, field: string) =>
  markup.match(new RegExp(`data-target="${field}"[^>]*>(?:<span>)?([^<]*)`))?.[1]

describe.each(demos)("操作例: $name", ({ chapters, screen, entered = {}, sent = [] }) => {
  const beats = film(chapters)

  it("入力欄は空で始まり、打った文字と貼り付けた文字だけが入る", () => {
    expect(beats[0]).toMatchObject({ entries: {}, sent: [], done: new Set() })
    const texts = Object.entries(entered).map(([name, text]) => [name, { text }])
    expect(beats.at(-1)).toMatchObject({ entries: Object.fromEntries(texts), sent })
  })

  it("打つ前の入力欄には、何も表示しない", () => {
    for (const field of Object.keys(entered)) {
      const before = beats.filter(beat => !beat.entries[field])
      const texts = before.map(beat => shown(renderToStaticMarkup(screen(beat)), field))
      expect(texts).toContain("")
      expect(texts.filter(Boolean)).toEqual([])
    }
  })

  it("場面は、並べた順に抜けなく進む", () => {
    expect([...new Set(beats.map(({ chapter }) => chapter))]).toEqual([...chapters.keys()])
  })

  it("カーソルが向かう場所は、その時点の画面にある", () => {
    const missing = beats.filter(
      beat =>
        beat.travel && !renderToStaticMarkup(screen(beat)).includes(`data-target="${beat.at}"`),
    )
    expect(missing.map(({ at }) => at)).toEqual([])
  })
})

describe("キーボードの操作", () => {
  it("日本語は、下線の付いた読みを1打ずつ出し、変換してから確定する", () => {
    expect(typing([["やき", "焼き"]]).map(({ entry }) => entry)).toEqual([
      { text: "", draft: "y" },
      { text: "", draft: "や" },
      { text: "", draft: "やk" },
      { text: "", draft: "やき" },
      { text: "", draft: "焼き", converted: true },
      { text: "焼き" },
    ])
  })

  it("英字は、1打ずつそのまま入る", () => {
    expect(typing(["mcp"]).map(({ entry }) => entry)).toEqual([
      { text: "m" },
      { text: "mc" },
      { text: "mcp" },
    ])
  })

  it("貼り付けた文は、Ctrl と V を押したときに一度に入る", () => {
    const beats = film([scene("貼り付ける", enter("url"), paste(endpoint))])
    const filled = (beat: Beat) => beat.entries.url !== undefined
    const pasted = beats.findIndex(filled)
    expect(beats[pasted - 1].keys).toEqual([true, false])
    expect(beats[pasted]).toMatchObject({
      keys: [true, true],
      entries: { url: { text: endpoint } },
    })
  })
})

describe("カーソルの道筋", () => {
  const from = { x: -40, y: 80 }
  const to = { x: 120, y: -60 }

  it("今の場所から始まり、押す場所で止まる", () => {
    const { at } = pointerPath(from, to, 40)
    expect(at(0)).toEqual(from)
    expect(at(1)).toEqual(to)
    expect(pointerPath(to, to, 40)).toMatchObject({ ms: 0 })
  })

  it("遠いほど、押す所が小さいほど、時間がかかる", () => {
    const near = { x: 0, y: 40 }
    expect(pointerPath(from, to, 40).ms).toBeGreaterThan(pointerPath(from, near, 40).ms)
    expect(pointerPath(from, to, 24).ms).toBeGreaterThan(pointerPath(from, to, 40).ms)
  })

  it("着く前に遅くなる", () => {
    const { at } = pointerPath(from, to, 40)
    const moved = (start: number, end: number) =>
      Math.hypot(at(end).x - at(start).x, at(end).y - at(start).y)
    expect(moved(0.9, 1)).toBeLessThan(moved(0.4, 0.5) / 5)
  })
})
