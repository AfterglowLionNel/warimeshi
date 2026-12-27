# 素材と取り入れたコードの出典

| 素材 | 場所 | 出典とライセンス |
|---|---|---|
| ロゴ「二つの椀」 | `assets/warimeshi.svg`、小さい寸法用の `assets/warimeshi-16.svg` | warimeshiのために作ったもの |
| タブとホーム画面のアイコン | `public/icon.svg`、`public/icon-*.png`、`public/apple-touch-icon.png` | ロゴから `pnpm assets:brand` で書き出す |
| 挿絵 | `components/layout/illustrations.tsx` | warimeshiのために描いたSVG |
| 使い方のページの画像 | `public/guide/` | 架空のデータを使ったwarimeshiの画面と、見本のレシート |
| LINEの下部メニュー | `assets/line/richmenu.png` | `scripts/line-richmenu-image.py` で作る。文字はZen Kaku Gothic New（`assets/line/ZenKakuGothicNew-OFL.txt`） |
| LINE公式アカウントのプロフィール画像 | `assets/line/profile.png` | ロゴから作ったもの |
| 共有したときの画像（OGP） | `app/opengraph-image.tsx` | ビルド時に作る。文字は下のWarimeshiOG |
| 画面の日本語 | 端末に入っているフォント | 配布しない |
| 画面の英字と数字 | Inter | [Google Fonts](https://github.com/google/fonts/tree/main/ofl/inter) からビルド時に取得し、サイトから配信する。SIL Open Font License（`public/licenses/Inter-OFL.txt`） |
| WarimeshiOG | `assets/fonts/WarimeshiOG.ttf` | [Zen Kaku Gothic New](https://github.com/google/fonts/tree/main/ofl/zenkakugothicnew) から必要な文字だけを取り出し、名前を変えたもの。SIL Open Font License（`public/licenses/ZenKakuGothicNew-OFL.txt`） |
| 操作のアイコン | Lucide | [ISC License](https://lucide.dev/license)（`public/licenses/lucide.txt`） |
| 画面の基本部品 | `components/ui/` | [shadcn/ui](https://ui.shadcn.com) の部品を、このサイトに合わせて直したもの。MIT License（`public/licenses/shadcn-ui.txt`） |
| AIアプリの中に出す注文の画面 | `lib/mcp/widget/order-pad.generated.ts` | `widgets/order-pad/index.html` に、MCP Appsのライブラリーを埋め込んだもの。埋め込んだコードは、MIT LicenseとApache License 2.0（`public/licenses/order-pad.txt`） |
| GoogleとLINEのマーク | `app/auth/login/login-buttons.tsx` | 各社の商標。使い方は [Googleの規定](https://developers.google.com/identity/branding-guidelines) と [LINEの規定](https://developers.line.biz/en/docs/line-login/login-button/) に従う |

`WarimeshiOG` は、共有したときの画像で使う文字だけを含む。文言を変えて新しい文字を使うときは、`scripts/subset-og-font.py` で作り直す。
