"use client"

import Link from "next/link"
import Image from "next/image"
import { BrandMark } from "@/components/layout/brand-mark"
import { useSearchParams } from "next/navigation"
import { Loader2, Sparkles, ArrowLeft } from "lucide-react"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"

export default function LoginPage() {
  const [csrfToken, setCsrfToken] = useState<string | null>(null)
  const [loading, setLoading] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [retry, setRetry] = useState(0)
  const searchParams = useSearchParams()
  const redirectParam = searchParams.get("redirect")
  // "//evil.com/..." 形式のプロトコル相対 URL を弾く (Open Redirect 防止)
  const callbackUrl =
    redirectParam &&
    redirectParam.startsWith("/") &&
    !redirectParam.startsWith("//") &&
    !redirectParam.startsWith("/\\")
      ? redirectParam
      : "/group"

  useEffect(() => {
    const controller = new AbortController()
    setLoadError(false)
    fetch("/api/auth/csrf", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) })
      .then(async res => { if (!res.ok) throw new Error(); const data = await res.json(); if (!data.csrfToken) throw new Error(); return data })
      .then(data => setCsrfToken(data.csrfToken))
      .catch(() => { if (!controller.signal.aborted) setLoadError(true) })
    return () => controller.abort()
  }, [retry])

  return (
    <div className="min-h-svh w-full bg-background">
      <div className="mx-auto w-full max-w-sm px-6 pt-6">
        <div className="flex justify-end">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-[13px] text-[var(--wm-ink-3)] transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            閉じる
          </Link>
        </div>

        <div className="mt-10 text-center">
          <div
            className="mx-auto mb-4 inline-flex h-14 w-14 items-center justify-center rounded-[18px] text-white"
            style={{ background: "var(--wm-ink)" }}
          >
            <BrandMark size={56} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">おかえりなさい</h1>
          <p className="mt-2 text-[13.5px] text-[var(--wm-ink-2)]">
            ログインすると、別の端末でもグループの会計を確認できます
          </p>
        </div>

        <div className="mt-8 space-y-3">
          {loadError ? <div role="alert" className="space-y-3 text-sm"><p>ログインの準備ができませんでした。通信を確認して再試行してください。</p><Button onClick={() => setRetry(v => v + 1)}>再試行</Button></div> : !csrfToken ? (
            <div className="flex justify-center py-6">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <>
              <form method="post" action="/api/auth/signin/google" onSubmit={() => setLoading("google")}>
                <input type="hidden" name="csrfToken" value={csrfToken} />
                <input type="hidden" name="callbackUrl" value={callbackUrl} />
                <Button
                  type="submit"
                  variant="outline"
                  size="lg"
                  className="w-full bg-white text-[#1F1F1F] border-[#747775]"
                  disabled={loading !== null}
                >
                  {loading === "google" ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Image src="/brand/google-g.png" width={18} height={18} alt="" className="mr-2 object-contain" unoptimized />
                  )}
                  Googleで続ける
                </Button>
              </form>

              <form method="post" action="/api/auth/signin/line" onSubmit={() => setLoading("line")}>
                <input type="hidden" name="csrfToken" value={csrfToken} />
                <input type="hidden" name="callbackUrl" value={callbackUrl} />
                <div className="flex items-center justify-center gap-4 py-1">
                  <button id="line-login" type="submit" disabled={loading !== null} aria-labelledby="line-login-label"
                    className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#06C755] hover:bg-[#05B34C] active:bg-[#048B3B] disabled:opacity-50">
                    {loading === "line" ? <Loader2 aria-hidden="true" className="h-6 w-6 animate-spin text-white" /> : <Image src="/brand/line-login.png" width={44} height={44} alt="" unoptimized />}
                  </button>
                  <label id="line-login-label" htmlFor="line-login" className="cursor-pointer py-3 text-sm font-semibold">LINEでログイン</label>
                </div>
              </form>
            </>
          )}
        </div>

        {/* ソロモード誘導カード */}
        <div className="mt-8 rounded-[12px] bg-[var(--wm-surface)] p-4 text-[12px] leading-relaxed text-[var(--wm-ink-2)]">
          <div className="mb-1 flex items-center gap-2 font-semibold text-foreground">
            <Sparkles className="h-3.5 w-3.5" />
            登録不要で試したい方は
          </div>
          ソロモードならログインせずに使えます。データは端末に保存されます。
          <Link
            href="/solo"
            className="mt-2 block text-[13px] font-bold text-primary hover:underline"
          >
            ソロモードで試す →
          </Link>
        </div>
      </div>
    </div>
  )
}
