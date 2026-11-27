"use client"

export type GroupView = "orders" | "menu" | "checkout"

const VIEWS: { key: GroupView; label: string }[] = [
  { key: "orders", label: "注文" },
  { key: "menu", label: "メニュー" },
  { key: "checkout", label: "お会計" },
]

/** 合計のすぐ下で「注文・メニュー・お会計」を切り替える。手入力とメニューからの注文を同じ画面に混ぜない。 */
export function ViewSwitch({ view, onChange, cartCount }: { view: GroupView; onChange: (view: GroupView) => void; cartCount: number }) {
  return (
    <nav aria-label="表示の切り替え" className="grid grid-cols-3 gap-1 rounded-[12px] bg-[var(--wm-surface)] p-1">
      {VIEWS.map(({ key, label }) => {
        const active = view === key
        return (
          <button
            key={key}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => onChange(key)}
            className={`relative min-h-11 rounded-[9px] px-2 text-[13.5px] font-semibold transition-colors ${
              active ? "bg-card text-foreground shadow-sm" : "text-[var(--wm-ink-3)] hover:text-foreground"
            }`}
          >
            {label}
            {key === "menu" && cartCount > 0 && (
              <span className="wm-num ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--wm-accent)] px-1.5 text-[11px] font-bold text-white" aria-label={`選択中 ${cartCount}品`}>
                {cartCount}
              </span>
            )}
          </button>
        )
      })}
    </nav>
  )
}
