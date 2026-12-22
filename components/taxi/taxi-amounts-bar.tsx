import { useEffect, useState } from "react"
import { ChevronDown } from "lucide-react"
import type { taxiGroups } from "@/lib/utils/share-amounts"
import { formatYen } from "@/lib/utils/format"

function range(lines: { amount: number }[]) {
  const amounts = lines.map(line => line.amount)
  const low = Math.min(...amounts)
  const high = Math.max(...amounts)
  return low === high ? formatYen(low) : low.toLocaleString("ja-JP") + "〜" + formatYen(high)
}

export function TaxiAmountsBar({ groups, estimate }: {
  groups: ReturnType<typeof taxiGroups>; estimate: boolean
}) {
  const [below, setBelow] = useState(false)
  useEffect(() => {
    const target = document.getElementById("taxi-receipt")
    if (!target) return
    const observer = new IntersectionObserver(([entry]) => {
      setBelow(!entry.isIntersecting && entry.boundingClientRect.top > 0)
    }, { rootMargin: "0px 0px -190px 0px" })
    observer.observe(target)
    return () => observer.disconnect()
  }, [])
  const prices = groups.flatMap(group => group.lines)
  const separate = groups.length === 2 && groups.every(g => range(g.lines).length <= 10)
  if (!below) return null
  return <div className="taxi-bar">
    <button type="button" onClick={() => {
      const receipt = document.getElementById("taxi-receipt")
      receipt?.focus({ preventScroll: true })
      receipt?.scrollIntoView({ block: "start" })
    }}>
      {separate ? groups.map((group, index) => <span key={index}>
        <small>{estimate ? "概算 " : ""}{group.label}</small><b>{range(group.lines)}</b>
      </span>) : <span><small>{estimate ? "1人あたりの概算" : "1人あたり"}</small><b>{range(prices)}</b></span>}
      <ChevronDown size={19} aria-hidden /><span className="sr-only">割り勘の結果へ</span>
    </button>
  </div>
}
