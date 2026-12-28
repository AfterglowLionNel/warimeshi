import { useEffect, useEffectEvent, useRef, type RefObject } from "react"
import { pointerPath, type Point } from "./path"
import type { Beat } from "./script"

type Spot = {
  target: HTMLElement
  pointer: Beat["pointer"]
  point: Point
  size: number
  covers: (point: Point) => boolean
}

/** 再生を始めるときの場所。枠の中心から、少し右下。 */
const start: Point = { x: 34, y: 84 }

/** 押す場所を測る。拡大していても、画面の中心からの距離で同じように扱える。 */
function locate(stage: HTMLElement, { at, pointer }: Pick<Beat, "at" | "pointer">) {
  const target = stage.querySelector<HTMLElement>(`[data-target="${at}"]`)
  const view = stage.getBoundingClientRect()
  if (!target || !view.width) return
  const box = target.getBoundingClientRect()
  const scale = view.width / stage.offsetWidth
  const [width, height] = [box.width / scale, box.height / scale]
  const left = (box.left - view.left - view.width / 2) / scale
  const top = (box.top - view.top - view.height / 2) / scale
  const { align } = target.dataset
  const inset =
    align === "left" ? Math.min(width * 0.34, 96) : align === "right" ? width - 20 : width * 0.55
  return {
    target,
    pointer,
    point: { x: left + inset, y: top + height * 0.57 },
    size: Math.min(width, height),
    covers: ({ x, y }) => x >= left && x <= left + width && y >= top && y <= top + height,
  } satisfies Spot
}

/** 画面を描き直すたびに、前からたった時間を渡す。step が false を返すと終わる。 */
function eachFrame(step: (ms: number) => boolean) {
  let before = performance.now()
  let request = requestAnimationFrame(function frame(now) {
    const ms = Math.max(0, now - before)
    before = now
    if (step(ms)) request = requestAnimationFrame(frame)
  })
  return () => cancelAnimationFrame(request)
}

/**
 * カーソルを動かし、重なった所に data-hover を付ける。
 * 1秒に何十回も動くので、React の状態にせず、要素を直接書き換える。
 */
function usePointer({
  stage,
  beat,
  running,
  active,
  onArrive,
}: {
  stage: RefObject<HTMLDivElement | null>
  beat: Beat
  running: boolean
  active: boolean
  onArrive: () => void
}) {
  const pointer = useRef<HTMLDivElement>(null)
  const position = useRef(start)
  const under = useRef<Spot>(undefined)
  const trip = useRef<{ beat: Beat; elapsed: number; path: ReturnType<typeof pointerPath> }>(
    undefined,
  )

  const move = useEffectEvent((point: Point, spot?: Spot) => {
    position.current = point
    const element = pointer.current
    if (!element) return
    element.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`
    if (under.current?.target !== spot?.target) delete under.current?.target.dataset.hover
    if (spot) spot.target.dataset.hover = "true"
    element.dataset.shape = spot?.pointer ?? "arrow"
    under.current = spot
  })
  const arrive = useEffectEvent(onArrive)
  const settle = useEffectEvent(() => {
    if (beat.travel && active) return
    const spot = stage.current && locate(stage.current, beat)
    if (spot) move(spot.point, { ...spot, pointer: under.current?.pointer ?? spot.pointer })
    // 押した結果、その場所が消えたとき
    else if (under.current && !under.current.target.isConnected) move(position.current)
  })

  useEffect(() => {
    const frame = stage.current
    if (!frame || !active || !running || !beat.travel) return
    const goal = locate(frame, beat)
    if (!goal) return arrive()
    if (trip.current?.beat !== beat)
      trip.current = {
        beat,
        elapsed: 0,
        path: pointerPath(position.current, goal.point, goal.size),
      }
    const { current: journey } = trip
    const { path } = journey
    const jump = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const left = under.current?.target.isConnected ? under.current : undefined
    return eachFrame(ms => {
      journey.elapsed += ms
      const progress = jump || !path.ms ? 1 : Math.min(journey.elapsed / path.ms, 1)
      const point = path.at(progress)
      move(
        point,
        [goal, left].find(spot => spot?.covers(point)),
      )
      if (progress === 1) arrive()
      return progress < 1
    })
  }, [stage, beat, running, active])

  // 画面の大きさや中身が変わったときは、今の場所に置き直す。
  useEffect(() => settle(), [beat.at, beat.done, beat.travel, active])
  useEffect(() => {
    if (!stage.current) return
    const observer = new ResizeObserver(() => settle())
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [stage])

  return pointer
}

// 先端（指先、棒の中心）が、枠の (0, 0) に重なるように置く。
const shapes = {
  arrow: { offset: [4, 2], path: "M4 2v17.4l4.1-3.8 2.8 6.3 2.9-1.3-2.8-6.1h5.6z" },
  hand: {
    offset: [9, 2],
    path: "M7.5 13.2V3.6a1.55 1.55 0 0 1 3.1 0v5.6-.7a1.5 1.5 0 0 1 3 0v.9-.4a1.5 1.5 0 0 1 3 0v1.2-.2a1.45 1.45 0 0 1 2.9 0v5.2c0 3.8-2.2 6.3-5.7 6.3h-1.3c-2.1 0-3.6-.9-4.7-2.6l-3.1-4.7c-.6-.9-.4-1.9.4-2.4.8-.6 1.7-.3 2.4.4z",
  },
  text: {
    offset: [12, 12],
    path: "M8.5 4.5c2 0 3.5.6 3.5 2.2v10.6c0 1.6-1.5 2.2-3.5 2.2M15.5 4.5c-2 0-3.5.6-3.5 2.2v10.6c0 1.6 1.5 2.2 3.5 2.2",
  },
}

export function DemoPointer(props: Parameters<typeof usePointer>[0]) {
  const pointer = usePointer(props)
  const { beat } = props
  return (
    <div
      ref={pointer}
      className="demo-pointer"
      data-shape="arrow"
      style={{ transform: `translate3d(${start.x}px, ${start.y}px, 0)` }}
      data-hidden={beat.pointer === "hidden"}
      data-pressed={beat.pressed}
    >
      {Object.entries(shapes).map(([name, { offset, path }]) => (
        <svg
          key={name}
          data-name={name}
          width={24}
          height={24}
          viewBox="0 0 24 24"
          style={{ left: -offset[0], top: -offset[1], transformOrigin: offset.join("px ") + "px" }}
        >
          <path d={path} />
        </svg>
      ))}
      {beat.presses > 0 && <i key={beat.presses} />}
    </div>
  )
}
