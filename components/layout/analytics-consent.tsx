"use client"
import { useEffect, useRef, useState } from "react"
import { Analytics } from "@vercel/analytics/next"
import { PUBLIC_PATHS } from "@/lib/site"
import { Button } from "@/components/ui/button"

const KEY = "warimeshi-analytics-consent"
export function AnalyticsConsent() {
  const [choice, setChoice] = useState<string | null>("pending")
  const [open, setOpen] = useState(false)
  const consent = useRef(false)
  useEffect(() => {
    const sync = () => {
      let next = "denied"
      try {
        next = localStorage.getItem(KEY) || ""
      } catch {
        /* Storage failure keeps tracking denied. */
      }
      consent.current = next === "granted"
      setChoice(next || null)
    }
    sync()
    window.addEventListener("storage", sync)
    return () => {
      consent.current = false
      window.removeEventListener("storage", sync)
    }
  }, [])
  const choose = (next: string) => {
    consent.current = next === "granted"
    try {
      localStorage.setItem(KEY, next)
    } catch {
      /* Current page choice still applies. */
    }
    setChoice(next)
    setOpen(false)
  }
  return (
    <>
      {choice === "granted" && (
        <Analytics
          beforeSend={event => {
            // The SDK script survives component unmount. Gate the retained callback too.
            if (!consent.current) return null
            const url = new URL(event.url)
            if (!(PUBLIC_PATHS as readonly string[]).includes(url.pathname)) return null
            return { ...event, url: url.origin + url.pathname }
          }}
        />
      )}
      <div className="mx-auto max-w-6xl px-5 pb-6 text-sm">
        <button className="min-h-11 underline" onClick={() => setOpen(true)}>
          計測設定
        </button>
        {(choice === null || open) && (
          <section
            aria-label="任意の利用状況計測"
            className="space-y-3 rounded-xl border bg-card p-4"
          >
            <p>
              サイト改善のため、公開ページの利用状況をVercel Web
              Analyticsで計測してもよいですか。個別会計や入力内容は送りません。
            </p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => choose("denied")} variant="outline">
                拒否する・同意を撤回
              </Button>
              <Button onClick={() => choose("granted")}>同意する</Button>
            </div>
          </section>
        )}
      </div>
    </>
  )
}
