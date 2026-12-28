import type { ReactNode } from "react"
import { Check, ChevronDown, Copy, LoaderCircle, MessageCircle } from "lucide-react"
import { BrandMark } from "@/components/layout/brand-mark"
import type { Shot } from "./script"
import type { Entry } from "./typing"

export type Tab = { id: "warimeshi" | "ai"; name: string; loading?: boolean }

/** ブラウザーの画面。操作例は押せない絵なので、カーソルで押す所には data-target で名前を付ける。 */
export function Browser({
  tabs,
  current,
  children,
}: {
  tabs: Tab[]
  current: Tab["id"]
  children: ReactNode
}) {
  return (
    <div className="demo-browser" data-page={tabs.find(({ id }) => id === current)?.name}>
      <div className="demo-tabs">
        {tabs.map(({ id, name, loading }) => (
          <span key={id} data-target={"tab-" + id} data-current={id === current}>
            {loading ? (
              <LoaderCircle size={14} className="demo-spin" />
            ) : id === "warimeshi" ? (
              <BrandMark size={14} />
            ) : (
              <MessageCircle size={14} />
            )}
            {name}
          </span>
        ))}
      </div>
      <div className="demo-page">{children}</div>
    </div>
  )
}

/** warimeshi のページ。ボタンと枠は、サイトと同じスタイルで描く。 */
export function SitePage({ children }: { children: ReactNode }) {
  return (
    <div className="demo-site">
      <div className="demo-brand">
        <BrandMark size={22} />
        warimeshi
      </div>
      {children}
    </div>
  )
}

export function CopyButton({
  className,
  label = "コピー",
  copiedLabel = "コピー済み",
  shot,
}: {
  className: string
  label?: string
  copiedLabel?: string
  shot: Shot
}) {
  const copied = shot.done.has("copy")
  return (
    <span className={className} data-target="copy">
      {copied ? <Check size={17} /> : <Copy size={17} />}
      {copied ? copiedLabel : label}
    </span>
  )
}

/** 入力中の文字と、まばたきする縦線。打つたびに、縦線は点いた状態から始まる。 */
export function Typed({
  entry: { text, draft = "", converted } = { text: "" },
  focused,
  placeholder,
}: {
  entry?: Entry
  focused: boolean
  placeholder?: string
}) {
  return (
    <>
      {text}
      {draft && <u data-converted={converted}>{draft}</u>}
      {focused && <i key={text + draft} className="demo-caret" />}
      {!text && !draft && <span className="demo-placeholder">{placeholder}</span>}
    </>
  )
}

export function TextField({
  name,
  label,
  shot,
  value,
}: {
  name: string
  label: string
  shot: Shot
  /** アプリが入れた値。打った文字や貼り付けた文字を見せるときは渡さない。 */
  value?: string
}) {
  const focused = shot.focus === name
  return (
    <>
      <div className="demo-label">{label}</div>
      <div className="demo-input" data-target={name} data-align="left" data-focus={focused}>
        <span>{value ?? <Typed entry={shot.entries[name]} focused={focused} />}</span>
      </div>
    </>
  )
}

export function Dropdown({
  name,
  label,
  choice,
  choices,
  shot: { done },
}: {
  name: string
  label: string
  choice: string
  choices: string[]
  shot: Shot
}) {
  const chosen = done.has(name + "-pick")
  const open = done.has(name) && !chosen
  return (
    <>
      <div className="demo-label">{label}</div>
      <div className="demo-dropdown">
        <div className="demo-input" data-target={name} data-align="right" data-focus={open}>
          {chosen ? choice : "選択"}
          <ChevronDown size={15} />
        </div>
        {open && (
          <div className="demo-options">
            {choices.map(item => (
              <div key={item} data-target={item === choice ? name + "-pick" : undefined}>
                {item}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

export function Submit({
  name,
  ready,
  busy = false,
  children,
}: {
  name: string
  ready: boolean
  busy?: boolean
  children: ReactNode
}) {
  return (
    <div className="demo-submit" data-target={name} data-disabled={!ready}>
      {busy && <LoaderCircle size={14} className="demo-spin" />}
      {children}
    </div>
  )
}

/** 貼り付けるときに押すキー */
export function Keys({ pressed }: { pressed: Shot["keys"] }) {
  if (!pressed) return null
  return (
    <div className="demo-keys">
      <kbd data-down={pressed[0]}>Ctrl</kbd>
      <kbd data-down={pressed[1]}>V</kbd>
    </div>
  )
}
