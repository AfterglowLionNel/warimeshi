// Only public, fixed values belong in an external install link. Never use the
// current route (which can contain a private table token) or a local dev origin.
export const endpoint = "https://warimeshi.com/api/mcp"

export const providers = {
  ChatGPT: {
    url: "https://chatgpt.com/plugins",
    help: "https://help.openai.com/ja-jp/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
    menu: "プラグイン",
    add: "カスタム MCP サーバーを追加",
  },
  Claude: {
    url: "https://claude.ai/customize/connectors",
    help: "https://support.claude.com/ja/articles/11175166-get-started-with-custom-connectors-using-remote-mcp",
    menu: "コネクタ",
    add: "カスタムコネクタを追加",
  },
} as const

export type Provider = keyof typeof providers

const install = new URL(providers.Claude.url)
install.searchParams.set("modal", "add-custom-connector")
install.searchParams.set("connectorName", "warimeshi")
install.searchParams.set("connectorUrl", endpoint)
export const claudeInstallUrl = install.href
