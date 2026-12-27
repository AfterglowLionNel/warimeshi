"use client"

export type GroupView = "orders" | "menu" | "checkout"
const VIEWS: { key: GroupView; label: string }[] = [
  { key: "orders", label: "注文" },
  { key: "menu", label: "メニュー" },
  { key: "checkout", label: "お会計" },
]

export function ViewSwitch({
  view,
  onChange,
  cartCount,
}: {
  view: GroupView
  onChange: (view: GroupView) => void
  cartCount: number
}) {
  return (
    <nav aria-label="テーブルの表示" className="text-tabs">
      {VIEWS.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          aria-current={view === key ? "page" : undefined}
          onClick={() => {
            if (view !== key) onChange(key)
          }}
        >
          {label}
          {key === "menu" && cartCount > 0 && (
            <span className="ml-1 text-sm" aria-label={`選択中 ${cartCount}品`}>
              ({cartCount})
            </span>
          )}
        </button>
      ))}
    </nav>
  )
}
