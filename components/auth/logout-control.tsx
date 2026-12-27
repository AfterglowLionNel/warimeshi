"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Loader2, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { safeSitePath } from "@/lib/line/safe-path"
import { cn } from "@/lib/utils"

function useLogout(redirectTo: string) {
  const [isPending, setIsPending] = useState(false)

  async function logout() {
    if (isPending) return
    setIsPending(true)
    try {
      // The POST already signs out with Auth.js. A guest is a separate session.
      const res = await fetch("/auth/logout", {
        method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15000),
      })
      if (!res.ok || !(await res.json())?.ok) throw new Error("logout")
      window.location.replace(safeSitePath(redirectTo) ?? "/")
    } catch {
      setIsPending(false)
      toast.error("ログアウトを確認できませんでした。通信を確認して、もう一度お試しください。")
    }
  }
  return { isPending, logout }
}

type LogoutButtonProps = Omit<React.ComponentProps<typeof Button>, "type" | "onClick"> & {
  redirectTo?: string
  iconOnly?: boolean
}

export function LogoutButton({
  redirectTo = "/",
  iconOnly = false,
  children,
  className,
  disabled,
  ...props
}: LogoutButtonProps) {
  const { isPending, logout } = useLogout(redirectTo)
  const Icon = isPending ? Loader2 : LogOut

  return (
    <Button
      type="button"
      className={className}
      disabled={disabled || isPending}
      onClick={() => {
        void logout()
      }}
      {...props}
    >
      <Icon className={cn("h-4 w-4", isPending && "animate-spin")} />
      {iconOnly ? <span className="sr-only">ログアウト</span> : children ?? "ログアウト"}
    </Button>
  )
}

interface LogoutMenuItemProps {
  redirectTo?: string
  className?: string
}

export function LogoutMenuItem({ redirectTo = "/", className }: LogoutMenuItemProps) {
  const { isPending, logout } = useLogout(redirectTo)
  const Icon = isPending ? Loader2 : LogOut

  return (
    <DropdownMenuItem
      disabled={isPending}
      className={cn("cursor-pointer text-destructive focus:text-destructive", className)}
      onSelect={(event) => {
        event.preventDefault()
        void logout()
      }}
    >
      <Icon className={cn("h-4 w-4 mr-2", isPending && "animate-spin")} />
      ログアウト
    </DropdownMenuItem>
  )
}
