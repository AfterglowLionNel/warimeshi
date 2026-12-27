import { useRef } from "react"
import { Plus, X } from "lucide-react"
import { NumberField, Stepper } from "@/components/layout/controls"
import { blankStop, kmError, type Stop } from "./taxi-draft"

export function StopFields({
  stops,
  onChange,
}: {
  stops: Stop[]
  onChange: (stops: Stop[]) => void
}) {
  const list = useRef<HTMLOListElement>(null)
  const people = stops.reduce((sum, stop) => sum + stop.count, 0)
  function update(id: string, changes: Partial<Stop>) {
    onChange(stops.map(stop => (stop.id === id ? { ...stop, ...changes } : stop)))
  }
  function focusStop(index: number) {
    requestAnimationFrame(() =>
      list.current?.querySelectorAll<HTMLInputElement>("[data-distance]")[index]?.focus(),
    )
  }
  return (
    <div className="taxi-stops">
      <ol ref={list}>
        {stops.map((stop, index) => {
          const place = `${index + 1}か所目`
          const distanceLabel = index ? "前の場所から" : "出発地から"
          return (
            <li key={stop.id}>
              <div className="taxi-stop-title">
                <label htmlFor={`taxi-stop-name-${index}`}>{place}</label>
                <input
                  autoComplete="off"
                  id={`taxi-stop-name-${index}`}
                  maxLength={100}
                  aria-label={`${place}の名前・場所（任意）`}
                  placeholder="名前・場所（任意）"
                  value={stop.name}
                  onChange={e => update(stop.id, { name: e.target.value })}
                />
                {stops.length > 2 && (
                  <button
                    type="button"
                    className="plain-action min-w-11"
                    aria-label={place + "を削除"}
                    onClick={() => {
                      onChange(stops.filter(s => s.id !== stop.id))
                      focusStop(Math.min(index, stops.length - 2))
                    }}
                  >
                    <X size={18} aria-hidden />
                  </button>
                )}
              </div>
              <div className="taxi-stop-data">
                <div>
                  <label htmlFor={`taxi-distance-${index}`} className="note block">
                    <span className="sr-only">{place}の</span>
                    {distanceLabel}
                    <span className="sr-only">の距離（km）</span>
                  </label>
                  <NumberField
                    id={`taxi-distance-${index}`}
                    data-distance=""
                    value={stop.km}
                    unit="km"
                    inputMode="decimal"
                    maxLength={32}
                    error={kmError(stop.km)}
                    onChange={km => update(stop.id, { km })}
                  />
                </div>
                <div>
                  <div className="note">降りる人数</div>
                  <Stepper
                    label={place + "で降りる人数"}
                    value={stop.count}
                    max={Math.min(99, 990 - people + stop.count)}
                    onChange={count => update(stop.id, { count })}
                  />
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      <button
        type="button"
        className="outline-action w-full add-stop"
        id="taxi-add-segment"
        disabled={stops.length >= 30 || people >= 990}
        onClick={() => {
          onChange([...stops, blankStop(crypto.randomUUID())])
          focusStop(stops.length)
        }}
      >
        <Plus size={18} />
        降りる場所を追加
      </button>
    </div>
  )
}
