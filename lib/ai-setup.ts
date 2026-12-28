// Only public, fixed values belong in an external install link. Never use the
// current route (which can contain a private table token) or a local dev origin.
export const endpoint = "https://warimeshi.com/api/mcp"

export const providers = {
  ChatGPT: {
    chat: "https://chatgpt.com/",
    url: "https://chatgpt.com/plugins",
    help: "https://help.openai.com/ja-jp/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
    menu: "プラグイン",
    add: "カスタム MCP サーバーを追加",
  },
  Claude: {
    chat: "https://claude.ai/new",
    url: "https://claude.ai/customize/connectors",
    help: "https://support.claude.com/ja/articles/11175166-get-started-with-custom-connectors-using-remote-mcp",
    menu: "コネクタ",
    add: "カスタムコネクタを追加",
  },
} as const

export type Provider = keyof typeof providers

// A registration's display name is self-reported. These exact callback patterns
// are only for choosing UI shortcuts, never for an OAuth authorization decision.
export function providerForRedirects(uris: string[]): Provider | null {
  if (!uris.length) return null
  if (uris.every(uri => uri === "https://claude.ai/api/mcp/auth_callback")) return "Claude"
  if (
    uris.every(
      uri =>
        uri === "https://chatgpt.com/connector_platform_oauth_redirect" ||
        /^https:\/\/chatgpt\.com\/connector\/oauth\/[a-zA-Z0-9_-]+$/.test(uri),
    )
  )
    return "ChatGPT"
  return null
}

const install = new URL(providers.Claude.url)
install.searchParams.set("modal", "add-custom-connector")
install.searchParams.set("connectorName", "warimeshi")
install.searchParams.set("connectorUrl", endpoint)
export const claudeInstallUrl = install.href

// The chat opens with the request already typed; the person still presses send.
// It carries the date and name of the table, so pass only the text shown on the
// screen and never an invitation.
export function chatUrl(app: Provider, request: string) {
  return providers[app].chat + "?q=" + encodeURIComponent(request)
}

// Only called on an explicit "copy and open" click. A denied clipboard must
// not send someone to a paste field with unrelated text still on the device.
export async function copyAndOpen(text: string, url: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    return "manual" as const
  }
  // A regular link remains available if the browser blocks the new tab.
  window.open(url, "_blank", "noopener,noreferrer")
  return "copied" as const
}
