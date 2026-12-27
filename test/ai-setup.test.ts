import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { GET as openGuide } from "@/app/gpt/route"
import { ConnectChoices } from "@/components/guide/ai-connect"
import {
  claudeInstallUrl,
  copyAndOpen,
  endpoint,
  providerForRedirects,
  providers,
} from "@/lib/ai-setup"

describe("AI setup shortcuts", () => {
  it("uses public URLs only and pre-fills the two Claude fields", () => {
    const url = new URL(claudeInstallUrl)
    expect(url.origin + url.pathname).toBe("https://claude.ai/customize/connectors")
    expect(url.hash + url.username + url.password).toBe("")
    expect([...url.searchParams]).toEqual([
      ["modal", "add-custom-connector"],
      ["connectorName", "warimeshi"],
      ["connectorUrl", "https://warimeshi.com/api/mcp"],
    ])
    expect(endpoint).toBe("https://warimeshi.com/api/mcp")
    expect(providers.ChatGPT.url).toBe("https://chatgpt.com/plugins")
    expect(openGuide().headers.get("Location")).toBe("/guide/ai#chatgpt")
  })

  it.each([true, false])(
    "offers the same two single-line links on any device (guide=%s)",
    guide => {
      const markup = renderToStaticMarkup(createElement(ConnectChoices, { guide }))
      const links =
        markup.replace(/<noscript>[\s\S]*?<\/noscript>/g, "").match(/<a [^>]*>[\s\S]*?<\/a>/g) ?? []
      expect(links.map(a => a.replace(/<[^>]*>/g, ""))).toEqual(["Claude", "ChatGPT"])
      expect(links[0]).toContain('href="https://claude.ai/customize/connectors?')
      expect(links[1]).toContain('href="https://chatgpt.com/plugins"')
      for (const link of links) expect(link).toContain('rel="noopener noreferrer"')
    },
  )

  it("never uses a self-declared name, an unrelated host or an ambiguous client as a service identity", () => {
    const gpt = "https://chatgpt.com/connector_platform_oauth_redirect"
    const claude = "https://claude.ai/api/mcp/auth_callback"
    expect(providerForRedirects([gpt])).toBe("ChatGPT")
    expect(providerForRedirects([gpt, "https://chatgpt.com/connector/oauth/cb-13"])).toBe("ChatGPT")
    expect(providerForRedirects([claude])).toBe("Claude")
    for (const uris of [
      [],
      [gpt, claude],
      [claude, "invalid"],
      ["https://claude.ai.invalid/return"],
      ["https://claude.ai@other.example/return"],
      ["https://user@chatgpt.com/cb"],
      ["https://claude.ai:8080/"],
      ["https://chatgpt.com/unrelated"],
      ["http://claude.ai/api/mcp/auth_callback"],
      ["http://localhost/callback"],
    ]) {
      expect(providerForRedirects(uris)).toBeNull()
    }
  })
})

describe("copy then open a provider", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("copies the text only on the device and opens a fixed URL without a referrer", async () => {
    const writeText = vi.fn(async () => undefined),
      open = vi.fn()
    vi.stubGlobal("navigator", { clipboard: { writeText } })
    vi.stubGlobal("window", { open })
    for (const [app, url] of [
      ["plugins", "https://chatgpt.com/plugins"],
      ["ChatGPT", "https://chatgpt.com/"],
      ["Claude", "https://claude.ai/new"],
    ] as const) {
      const text = app === "plugins" ? endpoint : "架空のテーブル & 団体名 # 1"
      expect(await copyAndOpen(text, app)).toBe("copied")
      expect(writeText).toHaveBeenLastCalledWith(text)
      expect(open).toHaveBeenLastCalledWith(url, "_blank", "noopener,noreferrer")
    }
    expect(open).toHaveBeenCalledTimes(3)
  })

  it("leaves the current screen in place when clipboard access is denied or unavailable", async () => {
    const open = vi.fn()
    vi.stubGlobal("window", { open })
    for (const clipboard of [
      undefined,
      {
        writeText: async () => {
          throw new Error("denied")
        },
      },
    ]) {
      vi.stubGlobal("navigator", { clipboard })
      expect(await copyAndOpen(endpoint, "plugins")).toBe("manual")
      expect(await copyAndOpen("例", "Claude")).toBe("manual")
    }
    expect(open).not.toHaveBeenCalled()
  })
})
