import { useEffect, useRef, useState } from "react"
import { ChevronDown } from "lucide-react"
import type { taxiGroups } from "@/lib/utils/share-amounts"
import { formatYen } from "@/lib/utils/format"

function range(lines: { amount: number }[]) {
  const amounts = lines.map(line => line.amount)
  const low = Math.min(...amounts)
  const high = Math.max(...amounts)
  return low === high ? formatYen(low) : low.toLocaleString("ja-JP") + "〜" + formatYen(high)
}

export function TaxiAmountsBar({
  groups,
  estimate,
}: {
  groups: ReturnType<typeof taxiGroups>
  estimate: boolean
}) {
  const [below, setBelow] = useState(false)
  const summary = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const target = document.getElementById("taxi-receipt")
    if (!target) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        setBelow(!entry.isIntersecting && entry.boundingClientRect.top > 0)
      },
      { rootMargin: "0px 0px -190px 0px" },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const bar = summary.current
    if (!below || !bar || !bar.offsetHeight) return
    const active = document.activeElement
    if (
      active instanceof HTMLElement &&
      active.closest(".taxi-tool fieldset") &&
      active.getBoundingClientRect().bottom > bar.getBoundingClientRect().top
    ) {
      active.scrollIntoView({ block: "nearest" })
    }
  }, [below, groups])
  const prices = groups.flatMap(group => group.lines)
  const detailed =
    groups.length === 1 ||
    (groups.length === 2 &&
      groups.every(group =>
        group.lines.every(line => group.lines.length === 1 || line.amount < 1_000_000),
      ))
  const passengers = groups.reduce((n, group) => n + group.count, 0)
  if (!below) return null
  return (
    <div className="taxi-bar" ref={summary}>
      <button
        type="button"
        onClick={() => {
          const receipt = document.getElementById("taxi-receipt")
          receipt?.focus({ preventScroll: true })
          receipt?.scrollIntoView({ block: "start" })
        }}
      >
        {detailed ? (
          groups.map((group, index) => (
            <span key={index}>
              <small>
                {estimate ? "概算 " : ""}
                <span>{groups.length === 1 ? "1人あたり" : group.label}</span>
                {group.count > 1 && `（${group.count}人）`}
              </small>
              {group.lines.map(line => (
                <b key={line.amount}>
                  {group.lines.length > 1 && <span>{line.count}人は</span>}
                  {groups.length > 1 && group.count > 1 && group.lines.length === 1 && "各"}
                  {formatYen(line.amount)}
                </b>
              ))}
            </span>
          ))
        ) : (
          <span>
            <small>
              {estimate ? "1人あたりの概算" : "1人あたり"} ・ {groups.length}か所で{passengers}人
            </small>
            <b>{range(prices)}</b>
          </span>
        )}
        <ChevronDown size={19} aria-hidden />
        <span className="sr-only">割り勘の結果へ</span>
      </button>
    </div>
  )
}
