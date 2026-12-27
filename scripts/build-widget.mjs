/* global URL */
// AI アプリの中に出す注文の画面（widgets/order-pad/index.html）を、1つの文字列にまとめて
// lib/mcp/widget/order-pad.generated.ts に書き出す。
//
//   node scripts/build-widget.mjs              書き出す
//   node scripts/build-widget.mjs --check      書き出し済みのものが最新かを確かめる（古ければ終了コード 1）
//   node scripts/build-widget.mjs --preview <out.html>
//                                              AI アプリの代わりをする簡単な土台に載せた、確認用の HTML を作る
//
// 画面の iframe は外部の読み込みを許さないので、MCP Apps のブラウザー用のまとまり（app-with-deps）を
// HTML の中に埋め込む。
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"

const require = createRequire(import.meta.url)
const root = new URL("../", import.meta.url)
const sourcePath = new URL("widgets/order-pad/index.html", root)
const outputPath = new URL("lib/mcp/widget/order-pad.generated.ts", root)
const PLACEHOLDER = "/*__EXT_APPS_BUNDLE__*/"

function extAppsBundle() {
  const code = readFileSync(require.resolve("@modelcontextprotocol/ext-apps/app-with-deps"), "utf8")
  // 末尾の export{…} を、画面のスクリプトから使える globalThis.ExtApps への代入に置き換える。
  const rewritten = code.replace(
    /export\{([^}]+)\};?\s*$/,
    (_, body) =>
      "globalThis.ExtApps={" +
      body
        .split(",")
        .map(pair => {
          const [local, exported] = pair.split(" as ").map(part => part.trim())
          return `${exported ?? local}:${local}`
        })
        .join(",") +
      "};",
  )
  if (rewritten === code)
    throw new Error("ext-apps のまとまりの形が変わりました。export の書き換えを見直してください。")
  // HTML の中に入れるので、</script を途中で閉じない形にする。
  return rewritten.replace(/<\/script/gi, "<\\/script")
}

export function buildOrderPadHtml(bundle = extAppsBundle()) {
  const html = readFileSync(sourcePath, "utf8")
  if (!html.includes(PLACEHOLDER))
    throw new Error("widgets/order-pad/index.html に埋め込み位置がありません。")
  return html.replace(PLACEHOLDER, () => bundle)
}

export function buildOrderPadModule() {
  // package.json は exports に無いので、まとまりのファイルの場所からたどる。
  const packageJson = new URL(
    "../../package.json",
    pathToFileURL(require.resolve("@modelcontextprotocol/ext-apps/app-with-deps")),
  )
  const version = JSON.parse(readFileSync(packageJson, "utf8")).version
  return [
    "// 自動生成: node scripts/build-widget.mjs（元は widgets/order-pad/index.html）。手で編集しない。",
    `// @modelcontextprotocol/ext-apps ${version} のブラウザー用のまとまりを埋め込んでいる。`,
    `export const ORDER_PAD_HTML = ${JSON.stringify(buildOrderPadHtml())}`,
    "",
  ].join("\n")
}

// 確認用: AI アプリの代わりに、決まった内容を渡して画面を出す。登録は成功したことにする。
function previewShim(sample) {
  return `globalThis.ExtApps={applyHostStyleVariables(){},App:class{
    constructor(){this.ontoolresult=null;this.onhostcontextchanged=null}
    async connect(){setTimeout(()=>this.ontoolresult&&this.ontoolresult(${JSON.stringify(sample)}),0)}
    getHostContext(){return{theme:new URLSearchParams(location.search).get("theme")||"light"}}
    async callServerTool(request){window.__lastCall=request;await new Promise(r=>setTimeout(r,200));return{structuredContent:{saved:request.arguments.lines.length,billAfter:{totalAmount:23870}}}}
    async sendMessage(message){window.__lastMessage=message}
    async updateModelContext(context){window.__lastContext=context}
    async openLink(){}
  }};`
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const previewIndex = process.argv.indexOf("--preview")
  if (previewIndex > 0) {
    const sample = {
      structuredContent: {
        billId: "00000000-0000-4000-8000-000000000000",
        billName: "忘年会（画面確認）",
        priceMode: "税抜",
        selfMemberId: "m1",
        members: [
          { memberId: "m1", displayName: "やまだ", canAddOrdersFor: true },
          { memberId: "m2", displayName: "たなか", canAddOrdersFor: true },
          { memberId: "m3", displayName: "すずき", canAddOrdersFor: true },
          { memberId: "m4", displayName: "さとう", canAddOrdersFor: true },
        ],
        categories: [
          {
            category: "飲み物",
            items: [
              { menuItemId: "i1", name: "生ビール", unitPrice: 580 },
              { menuItemId: "i2", name: "ハイボール", unitPrice: 480 },
              { menuItemId: "i3", name: "レモンサワー", unitPrice: 450 },
              { menuItemId: "i4", name: "ウーロン茶", unitPrice: 350 },
            ],
          },
          {
            category: "一品料理",
            items: [
              { menuItemId: "i5", name: "枝豆", unitPrice: 380 },
              { menuItemId: "i6", name: "冷やしトマト", unitPrice: 420 },
              { menuItemId: "i7", name: "だし巻き玉子", unitPrice: 520 },
            ],
          },
          {
            category: "揚げ物・焼き物",
            items: [
              { menuItemId: "i8", name: "唐揚げ", unitPrice: 680 },
              { menuItemId: "i9", name: "焼き鳥5本", unitPrice: 890 },
            ],
          },
          {
            category: "その他",
            items: [{ menuItemId: "i10", name: "バニラアイス", unitPrice: 320 }],
          },
        ],
      },
      _meta: { "warimeshi/padToken": "preview" },
    }
    writeFileSync(process.argv[previewIndex + 1], buildOrderPadHtml(previewShim(sample)))
    console.log("preview written")
  } else if (process.argv.includes("--check")) {
    const current = readFileSync(outputPath, "utf8")
    if (current !== buildOrderPadModule()) {
      console.error(
        "lib/mcp/widget/order-pad.generated.ts が古いままです。node scripts/build-widget.mjs を実行してください。",
      )
      process.exit(1)
    }
    console.log("order pad widget is up to date")
  } else {
    writeFileSync(outputPath, buildOrderPadModule())
    console.log("written", fileURLToPath(outputPath))
  }
}
