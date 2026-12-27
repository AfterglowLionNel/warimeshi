import type { RefObject } from "react"
import Link from "next/link"
import { ArrowLeft, Settings, Share2 } from "lucide-react"
import { BrandMark } from "@/components/layout/brand-mark"

export function TableHeader({
  readOnly,
  disabled,
  onInvite,
  onSettings,
  settingsButtonRef,
}: {
  readOnly: boolean
  disabled: boolean
  onInvite: (button: HTMLButtonElement) => void
  onSettings: () => void
  settingsButtonRef: RefObject<HTMLButtonElement | null>
}) {
  return (
    <header className="table-header">
      <div className="site-width">
        <Link href="/group" className="plain-action">
          <ArrowLeft size={17} aria-hidden />
          テーブル一覧
        </Link>
        <Link href="/" className="table-brand" aria-label="warimeshi ホーム">
          <BrandMark size={29} />
        </Link>
        <div className="table-tools">
          {!readOnly && (
            <button
              type="button"
              className="action-link"
              disabled={disabled}
              aria-haspopup="dialog"
              onClick={e => onInvite(e.currentTarget)}
            >
              <Share2 size={16} aria-hidden />
              招待
            </button>
          )}
          <button
            ref={settingsButtonRef}
            disabled={disabled}
            className="plain-action"
            type="button"
            aria-label="設定"
            onClick={onSettings}
          >
            <Settings size={20} aria-hidden />
          </button>
        </div>
      </div>
    </header>
  )
}
