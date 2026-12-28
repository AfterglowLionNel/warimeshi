/** 入力欄の中身。draft は、確定する前の下線が付いた文字。 */
export type Entry = { text: string; draft?: string; converted?: boolean }

/** 入力する文字。変換するものは、読みと変換後の文字を並べる。 */
export type Clause = string | [reading: string, written: string]

// かなは、子音の字が先に出て、母音を打つとかなに変わる。
const consonants = new Map(
  Object.entries({
    k: "かきくけこ",
    s: "さしすせそ",
    t: "たちつてと",
    n: "なにぬねのん",
    h: "はひふへほ",
    m: "まみむめも",
    y: "やゆよ",
    r: "らりるれろ",
    w: "わを",
    g: "がぎぐげご",
    z: "ざじずぜぞ",
    d: "だぢづでど",
    b: "ばびぶべぼ",
    p: "ぱぴぷぺぽ",
  }).flatMap(([letter, row]) => [...row].map(kana => [kana, letter] as const)),
)

// 打つ間隔のむら。いつ見ても同じ動きになるように、乱数は使わない。
const rhythm = [1, 0.72, 1.18, 0.86, 1.5, 0.74, 1.04, 0.9, 1.34, 0.8, 1.12]

/** 1回キーを打つごとの、入力欄の中身と、次に打つまでの時間。 */
export function typing(clauses: Clause[]) {
  const strokes: { ms: number; entry: Entry }[] = []
  let text = ""
  const press = (ms: number, entry: Entry) => strokes.push({ ms: Math.round(ms), entry })
  const uneven = (ms: number) => ms * rhythm[strokes.length % rhythm.length]

  clauses.forEach((clause, order) => {
    const [reading, written] = typeof clause === "string" ? [clause, clause] : clause
    // 長い文で待たせないように、少しずつ速く打つ。
    const tempo = Math.max(0.6, 1 - order * 0.1)
    if (/^[\x20-\x7e]+$/.test(reading)) {
      for (const letter of reading) press(uneven(125), { text: (text += letter) })
      return
    }
    let draft = ""
    for (const kana of reading) {
      const consonant = consonants.get(kana)
      if (consonant) press(uneven(56) * tempo, { text, draft: draft + consonant })
      press(uneven(62) * tempo, { text, draft: (draft += kana) })
    }
    if (written !== reading) press(300 * tempo, { text, draft: written, converted: true })
    press(170 * tempo, { text: (text += written) })
  })
  return strokes
}
