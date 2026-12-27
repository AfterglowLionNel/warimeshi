"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"

const providers = [
  {
    id: "google",
    label: "Google",
    icon: (
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24">
        <path
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          fill="#4285F4"
        />
        <path
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          fill="#34A853"
        />
        <path
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
          fill="#FBBC05"
        />
        <path
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          fill="#EA4335"
        />
      </svg>
    ),
  },
  {
    id: "line",
    label: "LINE",
    icon: (
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
        <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63h2.386c.349 0 .63.285.63.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63.349 0 .631.285.631.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.281.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" />
      </svg>
    ),
  },
] as const

type Available = Record<(typeof providers)[number]["id"], boolean>

export function LoginButtons({
  callbackUrl,
  available,
}: {
  callbackUrl: string
  available: Available
}) {
  const [token, setToken] = useState("")
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    let active = true
    fetch("/api/auth/csrf", { signal: controller.signal, cache: "no-store" })
      .then(async res => {
        const data = res.ok ? await res.json() : null
        if (!data?.csrfToken) throw new Error("csrf")
        if (active) setToken(data.csrfToken)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
      .finally(() => clearTimeout(timer))
    const resume = (e: PageTransitionEvent) => {
      if (e.persisted) {
        setLoading("")
        setToken("")
        setFailed(false)
        setRetry(n => n + 1)
      }
    }
    window.addEventListener("pageshow", resume)
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
      window.removeEventListener("pageshow", resume)
    }
  }, [retry])

  return (
    <div className="my-6 grid gap-3">
      {failed ? (
        <div role="alert">
          <p className="form-error">ログインの準備ができませんでした。通信を確認してください。</p>
          <button
            type="button"
            className="outline-action w-full"
            onClick={() => {
              setFailed(false)
              setRetry(n => n + 1)
            }}
          >
            もう一度試す
          </button>
        </div>
      ) : (
        providers
          .filter(({ id }) => available[id])
          .map(({ id, label, icon }) => (
            <form
              key={id}
              method="post"
              action={"/api/auth/signin/" + id}
              onSubmit={() => setLoading(id)}
            >
              <input type="hidden" name="csrfToken" value={token} />
              <input type="hidden" name="callbackUrl" value={callbackUrl} />
              <button
                type="submit"
                className={
                  id === "google"
                    ? "outline-action w-full"
                    : "flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#087D38] px-4 py-2.5 font-bold text-white hover:bg-[#06652E] disabled:opacity-60"
                }
                disabled={!token || !!loading}
              >
                {loading === id ? <Loader2 className="animate-spin" size={19} aria-hidden /> : icon}
                {label}
                {loading === id ? "を開いています…" : "で続ける"}
              </button>
            </form>
          ))
      )}
      {!failed && !token && (
        <span className="note" role="status">
          ログインを準備しています…
        </span>
      )}
    </div>
  )
}
