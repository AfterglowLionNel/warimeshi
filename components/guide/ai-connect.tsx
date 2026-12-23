"use client"

import { ArrowUpRight } from "lucide-react"
import { claudeInstallUrl } from "@/lib/ai-setup"

export function ClaudeConnect({ className, showInstructions = false }: {
  className: string; showInstructions?: boolean
}) {
  return <a className={className} href={claudeInstallUrl} target="_blank" rel="noopener noreferrer"
    onClick={event => {
      // Keep the recovery steps in the original tab if signing in drops the prefill.
      if (!showInstructions || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      window.location.hash = "claude"
    }}>
    Claudeに追加<ArrowUpRight size={16} aria-hidden />
  </a>
}
