"use client"

import { useId, useRef, useState, type ComponentProps, type ReactNode } from "react"
import { Check, Copy, Minus, Plus } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"

export function ConfirmAction({
  children,
  title,
  detail,
  action,
  onConfirm,
}: {
  children: ReactNode
  title: string
  detail: ReactNode
  action: string
  onConfirm: () => void
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{detail}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">キャンセル</AlertDialogCancel>
          <AlertDialogAction className="min-h-11" onClick={onConfirm}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function CopyAction({
  text,
  subject,
  label = "結果をコピー",
  successLabel = "コピーしました",
  className = "main-action w-full",
  disabled = false,
}: {
  text: string
  /** 同じ名前のボタンが並ぶときに、何をコピーするかを読み上げで伝える。 */
  subject?: string
  label?: string
  successLabel?: string
  className?: string
  disabled?: boolean
}) {
  const [result, setResult] = useState<{ text: string; ok: boolean } | null>(null)
  const manual = useRef<HTMLTextAreaElement>(null)
  const active = result?.text === text && !disabled
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setResult({ text, ok: true })
    } catch {
      setResult({ text, ok: false })
      requestAnimationFrame(() => {
        manual.current?.focus()
        manual.current?.select()
      })
    }
  }
  return (
    <div className="copy-action">
      <button type="button" className={className} disabled={disabled || !text} onClick={copy}>
        {active && result.ok ? <Check size={17} aria-hidden /> : <Copy size={17} aria-hidden />}
        <span aria-live="polite">
          {subject && <span className="sr-only">{subject}を</span>}
          {active && result.ok ? successLabel : label}
        </span>
      </button>
      {active && !result.ok && (
        <label className="line-note">
          自動でコピーできませんでした。下の文章を選んでコピーしてください。
          <textarea
            className="straight-input mt-2"
            ref={manual}
            readOnly
            value={text}
            onFocus={e => e.target.select()}
            rows={Math.min(7, text.split("\n").length + 1)}
          />
        </label>
      )}
    </div>
  )
}

export function Stepper({
  label,
  value,
  onChange,
  min = 1,
  max = 30,
  unit = "人",
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  unit?: string
}) {
  return (
    <div className="count-stepper" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={label + "を減らす"}
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
      >
        <Minus size={18} aria-hidden />
      </button>
      <span aria-live="polite" aria-atomic="true">
        <strong>{value}</strong>
        {unit}
      </span>
      <button
        type="button"
        aria-label={label + "を増やす"}
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
      >
        <Plus size={18} aria-hidden />
      </button>
    </div>
  )
}

export function normalizeNumber(raw: string) {
  const ascii = raw.replace(/[０-９．，]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
  return /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(ascii) ? ascii.replaceAll(",", "") : ascii
}

type NumberFieldProps = Omit<ComponentProps<"input">, "onChange" | "value" | "type" | "size"> & {
  unit?: string
  value: string
  onChange: (raw: string) => void
  error?: string
  large?: boolean
}

export function NumberField({
  unit = "円",
  value,
  onChange,
  error,
  large,
  inputMode = "numeric",
  ...props
}: NumberFieldProps) {
  const errorId = useId()
  const grouped = large && /^\d{1,9}$/.test(value)
  return (
    <div className="min-w-0">
      <div className={"number-field" + (large ? " large-number" : "")}>
        <input
          type="text"
          inputMode={inputMode}
          {...props}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : props["aria-describedby"]}
          value={value}
          onChange={e => onChange(normalizeNumber(e.target.value))}
        />
        {grouped && <b aria-hidden="true">{Number(value).toLocaleString("ja-JP")}</b>}
        <span aria-hidden="true">{unit}</span>
      </div>
      {error && (
        <p className="form-error" role="alert" id={errorId}>
          {error}
        </p>
      )}
    </div>
  )
}

export function Yen({ amount }: { amount: number }) {
  return (
    <strong className="yen">
      {amount.toLocaleString("ja-JP")}
      <small>円</small>
    </strong>
  )
}
