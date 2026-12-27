"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react"

// A chapter can contain several actual clicks. A field changes only after its click,
// never as soon as the pointer starts to travel towards it.
type Cue = { target: string; hold: number; typeText?: string; look?: boolean }
type Chapter = { caption: string; cues: Cue[] }
export const click = (target: string, hold = 950, typeText?: string): Cue => ({
  target,
  hold,
  typeText,
})
export const look = (target: string, hold = 1800): Cue => ({ target, hold, look: true })
export const scene = (caption: string, ...cues: Cue[]): Chapter => ({ caption, cues })
type Frame = {
  done: (target: string) => boolean
  current: string
  typed: string
}

const leadIn = 1700
const linger = 5100
const travel = 690
const hover = 290
const press = 165

export function Walkthrough({
  label,
  chapters,
  children,
  popupAction,
}: {
  label: string
  popupAction?: string
  chapters: Chapter[]
  children: (frame: Frame) => ReactNode
}) {
  const stage = useRef<HTMLElement>(null)
  const expandButton = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [visible, setVisible] = useState(false)
  const [auto, setAuto] = useState(false)
  const [play, setPlay] = useState<boolean | null>(null)
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<
    "intro" | "move" | "hover" | "press" | "hold" | "end" | "still"
  >("intro")
  const remaining = useRef({ id: "", ms: 0 })
  const cues = chapters.flatMap(({ cues }, step) => cues.map(cue => ({ ...cue, step })))
  const { target, hold, look, step, typeText } = cues[index]
  const last = chapters.length - 1
  const final = index === cues.length - 1
  const ended = phase === "end" || (phase === "still" && final)
  const playing = (play ?? auto) && !ended
  const running = visible && playing && (!popupAction || expanded)
  const still = phase === "still"
  const intro = phase === "intro" && !still
  const done = (name: string) => {
    const n = cues.findIndex(cue => cue.target === name)
    return n >= 0 && (n < index || (n === index && (still || phase === "hold" || ended)))
  }

  useEffect(() => {
    const element = stage.current
    if (!element) return
    const media = window.matchMedia("(prefers-reduced-motion: reduce)")
    const preference = () => {
      setAuto(!media.matches)
      if (media.matches) {
        setPlay(false)
        setPhase("still")
      }
    }
    preference()
    media.addEventListener("change", preference)
    return () => media.removeEventListener("change", preference)
  }, [])

  useEffect(() => {
    const element = stage.current
    if (!element) return
    let onScreen = false
    const update = () => setVisible((expanded || onScreen) && !document.hidden)
    const watcher = new IntersectionObserver(
      entries => {
        onScreen = entries[0].intersectionRatio >= 0.5 || entries[0].intersectionRect.height >= 290
        update()
      },
      { threshold: [0, 0.25, 0.4, 0.5, 0.75] },
    )
    watcher.observe(element)
    document.addEventListener("visibilitychange", update)
    if (expanded) update()
    return () => {
      watcher.disconnect()
      document.removeEventListener("visibilitychange", update)
    }
  }, [expanded])

  useEffect(() => {
    if (!running) return
    const id = target + phase
    const duration =
      phase === "intro"
        ? leadIn
        : phase === "move"
          ? travel
          : phase === "hover"
            ? hover
            : phase === "press"
              ? press
              : final
                ? linger
                : hold
    const clock = remaining.current
    if (clock.id !== id) {
      clock.id = id
      clock.ms = duration
    }
    const start = window.performance.now()
    const timer = window.setTimeout(() => {
      if (phase === "intro") setPhase("move")
      else if (phase === "move") setPhase("hover")
      else if (phase === "hover") setPhase(look ? "hold" : "press")
      else if (phase === "press") setPhase("hold")
      else if (final) setPhase("end")
      else {
        setIndex(index + 1)
        setPhase("move")
      }
    }, clock.ms)
    return () => {
      window.clearTimeout(timer)
      clock.ms = Math.max(0, clock.ms - (window.performance.now() - start))
    }
  }, [running, index, phase, target, final, look, hold])

  function seek(n: number) {
    remaining.current.id = ""
    setPlay(false)
    setPhase("still")
    setIndex(cues.findLastIndex(cue => cue.step === n))
  }
  function toggle() {
    if (ended) {
      setIndex(0)
      setPhase("intro")
      remaining.current.id = ""
    } else if (still) {
      setIndex(cues.findIndex(cue => cue.step === step))
      setPhase(step === 0 ? "intro" : "move")
    }
    setPlay(!playing)
  }
  const buttonName = ended ? "もう一度再生" : playing ? "一時停止" : "再生"

  const typed = useTypedText(typeText, running && phase === "hold", still)
  const attributes = {
    "data-running": running && !intro,
    "data-manual": still,
    "data-phase": phase,
    "data-cue": target,
    "data-intro": intro,
  }
  const player = (
    <>
      <DemoFrame
        {...{ intro, still, running, target }}
        pressed={!look && !still && (phase === "press" || phase === "hold")}
      >
        {children({ done, current: target, typed })}
      </DemoFrame>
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
          {chapters.map(({ caption }, n) => (
            <button
              key={caption}
              type="button"
              aria-label={caption}
              aria-pressed={n === step}
              data-past={n < step}
              onClick={() => seek(n)}
            >
              <span />
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="前の場面"
          disabled={step === 0}
          onClick={() => seek(step - 1)}
        >
          <ChevronLeft size={19} />
        </button>
        <button
          type="button"
          aria-label="次の場面"
          disabled={step === last}
          onClick={() => seek(step + 1)}
        >
          <ChevronRight size={19} />
        </button>
      </div>
      <p className="demo-caption" aria-live={playing ? "off" : "polite"}>
        <span>
          {step + 1} / {chapters.length}
        </span>
        {chapters[step].caption}
      </p>
    </>
  )
  return (
    <Dialog open={expanded} onOpenChange={setExpanded}>
      {popupAction ? (
        <figure ref={stage} className="order-demo-trigger">
          <DialogTrigger asChild>
            <button type="button" ref={expandButton} className="outline-action w-full">
              <Play size={16} fill="currentColor" aria-hidden />
              {popupAction}
            </button>
          </DialogTrigger>
        </figure>
      ) : (
        <figure ref={stage} className="guide-demo" aria-label={label} {...attributes}>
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
          {player}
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
        <div className="guide-demo" {...attributes}>
          {player}
        </div>
      </DialogContent>
    </Dialog>
  )
}

// Both views share one clock and one typed string. Switching size never starts
// a new timer or exposes a fraction of an untyped glyph.
function useTypedText(value = "", active: boolean, still: boolean) {
  const [length, setLength] = useState(0)
  useEffect(() => {
    if (!value) {
      setLength(0)
      return
    }
    if (!active || length === value.length) return
    const timer = window.setTimeout(() => setLength(n => n + 1), length === 0 ? 280 : 118)
    return () => window.clearTimeout(timer)
  }, [active, length, value])
  return still ? value : value.slice(0, length)
}

function DemoFrame({
  intro,
  still,
  running,
  target,
  pressed,
  children,
}: {
  intro: boolean
  still: boolean
  running: boolean
  target: string
  pressed: boolean
  children: ReactNode
}) {
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const frame = stage.current
    if (!frame) return
    if (intro) {
      frame.style.removeProperty("--cursor-x")
      frame.style.removeProperty("--cursor-y")
      return
    }
    const point = frame.querySelector<HTMLElement>('[data-target="' + target + '"]')
    if (!point) return
    const move = () => {
      const view = frame.getBoundingClientRect()
      const box = point.getBoundingClientRect()
      if (!view.width || !box.width) return
      const scale = view.width / frame.offsetWidth
      const inset =
        point.dataset.align === "right"
          ? box.width - 20 * scale
          : point.dataset.align === "left"
            ? 22 * scale
            : box.width * 0.55
      frame.style.setProperty(
        "--cursor-x",
        (Math.min(box.left - view.left + inset, view.width - 18 * scale) - view.width / 2) / scale +
          "px",
      )
      frame.style.setProperty(
        "--cursor-y",
        (Math.min(box.top - view.top + box.height * 0.57, view.height - 22 * scale) -
          view.height / 2) /
          scale +
          "px",
      )
    }
    const observer = new ResizeObserver(move)
    observer.observe(frame)
    observer.observe(point)
    point.dataset.point = "true"
    move()
    return () => {
      observer.disconnect()
      delete point.dataset.point
    }
  }, [target, intro, still])

  useEffect(() => {
    const pointer = stage.current?.querySelector(".demo-pointer")
    for (const animation of pointer?.getAnimations() ?? []) {
      if (!running && !still) animation.pause()
      else if (animation.playState === "paused") animation.play()
    }
  }, [running, still])

  return (
    <div ref={stage} className="demo-frame" aria-hidden="true">
      {children}
      <div className="demo-pointer">
        <MousePointer2 fill="currentColor" size={24} />
        {pressed && <i key={target} />}
      </div>
    </div>
  )
}
