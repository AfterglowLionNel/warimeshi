"use client"

import Link from "next/link"
import { createContext, useContext, type ReactNode } from "react"
import { CircleHelp, Plug, UserRound } from "lucide-react"

const SignedIn = createContext(false)

export function useSignedIn() {
  return useContext(SignedIn)
}

export function HeaderIdentity({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  return <SignedIn.Provider value={signedIn}>{children}</SignedIn.Provider>
}

export function NavigationLink({
  href,
  active,
  children,
}: {
  href: string
  active: boolean
  children: ReactNode
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      onNavigate={event => {
        // Next's same-page pushState clears the hash without notifying a guide reader.
        if (location.pathname === href && !location.search && location.hash) {
          event.preventDefault()
          location.hash = ""
        }
      }}
    >
      {children}
    </Link>
  )
}

export function HeaderTools({ active }: { active?: string }) {
  const signedIn = useContext(SignedIn)
  const login = active === "/group" ? "/auth/login?redirect=/group" : "/auth/login"
  return (
    <div className="mast-action site-tools">
      <NavigationLink href="/guide/ai" active={active === "/guide/ai"}>
        <Plug size={18} aria-hidden />
        AI連携
      </NavigationLink>
      <NavigationLink href="/guide" active={active === "/guide"}>
        <CircleHelp size={18} aria-hidden />
        ヘルプ
      </NavigationLink>
      <Link
        href={signedIn ? "/settings" : login}
        aria-current={active === "/settings" ? "page" : undefined}
      >
        <UserRound size={18} aria-hidden />
        {signedIn ? "設定" : "ログイン"}
      </Link>
    </div>
  )
}
