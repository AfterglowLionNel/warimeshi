import { useEffect, useRef, useState } from "react"
import type { Beat } from "./script"

/** 操作例の再生。visible が false の間は、続きの場所で止めておく。 */
export function usePlayback(beats: Beat[], visible: boolean) {
  const [index, setIndex] = useState(0)
  // 場面を選んだときや、動きを減らす設定では、その場面の終わりの画面を止めて見せる。
  const [still, setStill] = useState(false)
  const [auto, setAuto] = useState(false)
  const [chosen, setChosen] = useState<boolean>()
  const clock = useRef({ index: -1, left: 0 })

  const beat = beats[index]
  const last = beats.length - 1
  const ended = index === last
  const playing = (chosen ?? auto) && !ended
  const running = playing && visible

  function show(next: { index: number; still: boolean; playing: boolean }) {
    clock.current.index = -1
    setIndex(next.index)
    setStill(next.still)
    setChosen(next.playing)
  }
  const endOf = (chapter: number) => beats.findLastIndex(beat => beat.chapter === chapter)
  const next = () => setIndex(n => Math.min(n + 1, last))

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)")
    const follow = () => {
      setAuto(!media.matches)
      if (!media.matches) return
      setChosen(false)
      setStill(true)
      setIndex(n => beats.findLastIndex(({ chapter }) => chapter === beats[n].chapter))
    }
    follow()
    media.addEventListener("change", follow)
    return () => media.removeEventListener("change", follow)
  }, [beats])

  // カーソルが動くコマは、着いたときに next が呼ばれる。
  useEffect(() => {
    if (!running || beat.travel) return
    const time = clock.current
    if (time.index !== index) Object.assign(time, { index, left: beat.ms })
    const started = performance.now()
    const timer = window.setTimeout(() => setIndex(n => Math.min(n + 1, last)), time.left)
    return () => {
      window.clearTimeout(timer)
      time.left -= performance.now() - started
    }
  }, [running, beat, index, last])

  return {
    beat,
    playing,
    running,
    still,
    ended,
    next,
    seek: (chapter: number) => show({ index: endOf(chapter), still: true, playing: false }),
    toggle() {
      if (ended) show({ index: 0, still: false, playing: true })
      else if (still)
        show({
          index: beats.findIndex(({ chapter }) => chapter === beat.chapter),
          still: false,
          playing: true,
        })
      else setChosen(!playing)
    },
  }
}
export type Playback = ReturnType<typeof usePlayback>
