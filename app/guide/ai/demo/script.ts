import { typing, type Clause, type Entry } from "./typing"

/** ある時点の画面。操作例の部品は、これだけを見て描く。 */
export type Shot = {
  /** 済んだ操作。押した場所の名前が入る。 */
  done: ReadonlySet<string>
  entries: Readonly<Record<string, Entry>>
  /** チャットで送った文 */
  sent: readonly string[]
  /** 文字を打てる状態の入力欄 */
  focus?: string
  /** カーソルがある場所。動いている間は、向かっている場所。 */
  at?: string
  pointer: "arrow" | "hand" | "text" | "hidden"
  pressed?: boolean
  /** 押した回数 */
  presses: number
  /** 見比べてほしい所を、枠で囲む。 */
  looking?: boolean
  /** Ctrl と V を、それぞれ押しているか。使わない間は画面に出さない。 */
  keys?: [ctrl: boolean, v: boolean]
}

/** 次の画面に変わるまでの1コマ。travel のコマは、カーソルが着くまで続く。 */
export type Beat = Shot & { chapter: number; ms: number; travel?: boolean }

type Cut = Partial<Shot> & { ms: number; travel?: boolean }
type Step = (now: Shot) => Cut[]
export type Chapter = { caption: string; steps: Step[] }

export const scene = (caption: string, ...steps: Step[]): Chapter => ({ caption, steps })

const did = (now: Shot, name: string) => new Set(now.done).add(name)
const press = (now: Shot, at: string, pointer: Shot["pointer"]): Cut[] => [
  { ms: 0, travel: true, at, pointer, looking: false },
  { ms: 190 },
  { ms: 110, pressed: true, presses: now.presses + 1 },
]

/** 押す。after で、押した結果をほかの状態にも反映できる。 */
export const click =
  (at: string, after?: (now: Shot) => Partial<Shot>): Step =>
  now => [
    ...press(now, at, "hand"),
    { ms: 540, pressed: false, focus: undefined, done: did(now, at), ...after?.(now) },
  ]

/** 入力欄を押して、文字を打てる状態にする。 */
export const enter =
  (at: string): Step =>
  now => [...press(now, at, "text"), { ms: 440, pressed: false, focus: at }]

/** 選んでいる入力欄に、キーボードで打つ。 */
export const write =
  (...clauses: Clause[]): Step =>
  ({ focus = "", entries }) => [
    ...typing(clauses).map(({ ms, entry }): Cut => ({
      ms,
      pointer: "hidden",
      entries: { ...entries, [focus]: entry },
    })),
    { ms: 420 },
  ]

/** 選んでいる入力欄に、Ctrl + V で貼り付ける。 */
export const paste =
  (text: string): Step =>
  ({ focus = "", entries }) => [
    { ms: 300, pointer: "hidden", keys: [false, false] },
    { ms: 200, keys: [true, false] },
    { ms: 280, keys: [true, true], entries: { ...entries, [focus]: { text } } },
    { ms: 420, keys: [false, false] },
    { ms: 480, keys: undefined },
  ]

/** 見比べてほしい所に、カーソルを動かす。 */
export const look =
  (at: string, pointer: Shot["pointer"] = "arrow"): Step =>
  () => [
    { ms: 0, travel: true, at, pointer },
    { ms: 2100, looking: true },
  ]

/** 画面の側で何かが起きるまで待つ。 */
export const wait =
  (ms: number, name: string): Step =>
  now => [{ ms }, { ms: 520, done: did(now, name) }]

/** 場面の並びを、再生するコマの並びに直す。 */
export function film(chapters: Chapter[]): Beat[] {
  let now: Shot = { done: new Set(), entries: {}, sent: [], pointer: "arrow", presses: 0 }
  const beats: Beat[] = [{ ...now, chapter: 0, ms: 1000 }]
  chapters.forEach(({ steps }, chapter) => {
    for (const step of steps)
      for (const { ms, travel, ...change } of step(now)) {
        now = { ...now, ...change }
        beats.push({ ...now, chapter, ms, travel })
      }
  })
  const chapter = chapters.length - 1
  return [...beats, { ...now, chapter, ms: 2400 }, { ...now, chapter, ms: 0, pointer: "hidden" }]
}
