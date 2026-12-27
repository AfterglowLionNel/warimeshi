import { Minus, Plus } from "lucide-react"
import { MAX_QTY } from "./cart"

export function QuantityStepper({
  name,
  qty,
  disabled = false,
  onChange,
}: {
  name: string
  qty: number
  disabled?: boolean
  onChange: (delta: 1 | -1) => void
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      {qty > 0 && (
        <>
          <button
            type="button"
            aria-label={`${name}を1つ減らす`}
            onClick={() => onChange(-1)}
            className="inline-flex size-11 items-center justify-center rounded-full border border-[var(--wm-line-strong)] bg-card text-[var(--wm-ink-2)] active:bg-[var(--wm-surface)] disabled:opacity-40"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span
            className="wm-num min-w-7 text-center text-[16px] font-bold"
            aria-label={`${qty}個`}
          >
            {qty}
          </span>
        </>
      )}
      <button
        type="button"
        disabled={disabled || qty >= MAX_QTY}
        aria-label={`${name}を1つ増やす`}
        onClick={() => onChange(1)}
        className={`inline-flex size-11 items-center justify-center rounded-full transition-colors disabled:opacity-40 ${qty > 0 ? "bg-[var(--wm-accent)] text-white active:bg-[var(--wm-accent-pressed)]" : "border border-[var(--wm-line-strong)] bg-card text-[var(--wm-accent-pressed)] active:bg-[var(--wm-accent-soft)]"}`}
      >
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}
