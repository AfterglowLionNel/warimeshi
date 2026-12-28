export type Point = { x: number; y: number }

/** 手で動かしたマウスの道筋。少し弧を描き、着く前に遅くなる。 */
export function pointerPath(from: Point, to: Point, targetSize: number) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy)
  if (distance < 2) return { ms: 0, at: () => to }

  // 遠いほど、押す所が小さいほど、時間がかかる（フィッツの法則）。
  const ms = 230 + 125 * Math.log2(distance / Math.max(targetSize, 20) + 1)
  const bow = Math.min(distance * 0.1, 28) * (dx < 0 ? 1 : -1)
  const bend = {
    x: from.x + dx / 2 - (dy / distance) * bow,
    y: from.y + dy / 2 + (dx / distance) * bow,
  }
  return {
    ms,
    at(progress: number): Point {
      const t = slowToStop(progress)
      const along = (start: number, middle: number, end: number) =>
        (1 - t) ** 2 * start + 2 * t * (1 - t) * middle + t ** 2 * end
      return { x: along(from.x, bend.x, to.x), y: along(from.y, bend.y, to.y) }
    },
  }
}

/** すぐに速くなり、長めに減速する。 */
function slowToStop(progress: number) {
  const t = 1 - (1 - progress) ** 1.35
  return t ** 3 * (10 - 15 * t + 6 * t ** 2)
}
