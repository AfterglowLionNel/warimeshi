"use client"

import * as React from "react"
import * as SwitchPrimitive from "@radix-ui/react-switch"

import { cn } from "@/lib/utils"

function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "group/switch inline-flex size-11 shrink-0 items-center rounded-lg focus-visible:outline-[3px] focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="flex w-full rounded-full bg-[var(--wm-ink-3)] p-0.5 transition-colors group-data-[state=checked]/switch:bg-primary"
      >
        <SwitchPrimitive.Thumb
          data-slot="switch-thumb"
          className="pointer-events-none block size-5 rounded-full bg-white transition-transform data-[state=checked]:translate-x-full"
        />
      </span>
    </SwitchPrimitive.Root>
  )
}

export { Switch }
