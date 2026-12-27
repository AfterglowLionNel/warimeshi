"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Loader2, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type LogoutButtonProps = Pick<React.ComponentProps<typeof Button>, "variant" | "className">

export function LogoutButton({ variant, className }: LogoutButtonProps) {
  const [isPending, setIsPending] = useState(false)
  const Icon = isPending ? Loader2 : LogOut

  async function logout() {
    if (isPending) return
    setIsPending(true)
    try {
      // The POST already signs out with Auth.js. A guest is a separate session.
      const res = await fetch("/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok || !(await res.json())?.ok) throw new Error("logout")
      window.location.replace("/")
    } catch {
      setIsPending(false)
      toast.error("ログアウトを確認できませんでした。通信を確認して、もう一度お試しください。")
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      className={className}
      disabled={isPending}
      onClick={() => void logout()}
    >
      <Icon className={cn("h-4 w-4", isPending && "animate-spin")} />
      ログアウト
    </Button>
  )
}
