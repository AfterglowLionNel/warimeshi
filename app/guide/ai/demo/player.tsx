"use client"

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { ChevronLeft, ChevronRight, Expand, Pause, Play, RotateCcw } from "lucide-react"
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Keys } from "./parts"
import { DemoPointer } from "./pointer"
import { film, type Chapter, type Shot } from "./script"
import { usePlayback, type Playback } from "./use-playback"

/**
 * 操作例を再生する。本文の中と拡大した画面は、同じ再生を共有する。
 * 台本は最初に渡されたものを使うので、別の操作例に替えるときは key を変える。
 */
export function Walkthrough({
  label,
  chapters,
  popupAction,
  children,
}: {
  label: string
  chapters: Chapter[]
  /** 本文の中には出さず、この文言のボタンから拡大した画面だけで再生する。 */
  popupAction?: string
  children: (shot: Shot) => ReactNode
}) {
  const figure = useRef<HTMLElement>(null)
  const expandButton = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [beats] = useState(() => film(chapters))
  const onScreen = useOnScreen(figure, expanded)
  const playback = usePlayback(beats, onScreen && (!popupAction || expanded))
  const state = {
    "data-running": playback.running,
    "data-manual": playback.still,
    "data-pressed": playback.beat.pressed,
    "data-looking": playback.beat.looking,
  }
  const player = { captions: chapters.map(({ caption }) => caption), playback, children }
  return (
    <Dialog open={expanded} onOpenChange={setExpanded}>
      {popupAction ? (
        <figure ref={figure} className="order-demo-trigger">
          <DialogTrigger asChild>
            <button type="button" ref={expandButton} className="outline-action w-full">
              <Play size={16} fill="currentColor" aria-hidden />
              {popupAction}
            </button>
          </DialogTrigger>
        </figure>
      ) : (
        <figure ref={figure} className="guide-demo" aria-label={label} {...state}>
          <figcaption>
            <strong>{label}</strong>
            <DialogTrigger asChild>
              <button
                type="button"
                ref={expandButton}
                aria-label={"操作例を拡大（" + label + "）"}
                onMouseDown={event => event.preventDefault()}
              >
                <Expand size={16} aria-hidden />
                操作例を拡大
              </button>
            </DialogTrigger>
          </figcaption>
          <Player {...player} active={!expanded} />
        </figure>
      )}
      <DialogContent
        className="guide-lightbox guide-theater"
        aria-describedby={undefined}
        onCloseAutoFocus={event => {
          event.preventDefault()
          expandButton.current?.focus({ preventScroll: true })
        }}
      >
        <DialogTitle>{label}</DialogTitle>
        <div className="guide-demo" {...state}>
          <Player {...player} active />
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** 画面と操作ボタン。拡大している間は、本文の中のほう（active が false）のカーソルを止める。 */
function Player({
  captions,
  playback,
  active,
  children,
}: {
  captions: string[]
  playback: Playback
  active: boolean
  children: (shot: Shot) => ReactNode
}) {
  const stage = useRef<HTMLDivElement>(null)
  const { beat, running, next } = playback
  return (
    <>
      <div ref={stage} className="demo-frame" aria-hidden="true">
        {children(beat)}
        <Keys pressed={beat.keys} />
        <DemoPointer stage={stage} beat={beat} running={running} active={active} onArrive={next} />
      </div>
      <Controls captions={captions} playback={playback} />
    </>
  )
}

function Controls({ captions, playback }: { captions: string[]; playback: Playback }) {
  const { beat, playing, ended, seek, toggle } = playback
  const { chapter } = beat
  const buttonName = ended ? "もう一度再生" : playing ? "一時停止" : "再生"
  return (
    <>
      <div className="demo-controls">
        <button type="button" aria-label={buttonName} title={buttonName} onClick={toggle}>
          {ended ? (
            <RotateCcw size={18} />
          ) : playing ? (
            <Pause size={17} fill="currentColor" />
          ) : (
            <Play size={17} fill="currentColor" />
          )}
        </button>
        <div className="demo-seek" role="group" aria-label="操作例の場面">
          {captions.map((caption, n) => (
            <button
              key={caption}
              type="button"
              aria-label={caption}
              aria-pressed={n === chapter}
              data-past={n < chapter}
              onClick={() => seek(n)}
            >
              <span />
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="前の場面"
          disabled={chapter === 0}
          onClick={() => seek(chapter - 1)}
        >
          <ChevronLeft size={19} />
        </button>
        <button
          type="button"
          aria-label="次の場面"
          disabled={chapter === captions.length - 1}
          onClick={() => seek(chapter + 1)}
        >
          <ChevronRight size={19} />
        </button>
      </div>
      <p className="demo-caption" aria-live={playing ? "off" : "polite"}>
        <span>
          {chapter + 1} / {captions.length}
        </span>
        {captions[chapter]}
      </p>
    </>
  )
}

/** 半分以上見えていて、ほかのタブに移っていない間だけ再生する。 */
function useOnScreen(figure: RefObject<HTMLElement | null>, expanded: boolean) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!figure.current) return
    let onScreen = false
    const update = () => setVisible((expanded || onScreen) && !document.hidden)
    const watcher = new IntersectionObserver(
      ([{ intersectionRatio, intersectionRect }]) => {
        onScreen = intersectionRatio >= 0.5 || intersectionRect.height >= 290
        update()
      },
      { threshold: [0, 0.25, 0.4, 0.5, 0.75] },
    )
    watcher.observe(figure.current)
    document.addEventListener("visibilitychange", update)
    if (expanded) update()
    return () => {
      watcher.disconnect()
      document.removeEventListener("visibilitychange", update)
    }
  }, [figure, expanded])
  return visible
}
