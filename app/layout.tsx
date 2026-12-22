import type React from "react"
import type { Metadata, Viewport } from "next"
import { headers } from "next/headers"
import Script from "next/script"
import { Inter } from "next/font/google"
import { AnalyticsConsent } from "@/components/layout/analytics-consent"
import { Toaster } from "@/components/ui/sonner"
import { BottomTabBar } from "@/components/layout/bottom-tab-bar"
import { SiteFooter } from "@/components/layout/site-footer"
import "./globals.css"
import "./workspace.css"

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-inter",
  display: "swap",
})

export const metadata: Metadata = {
  title: {
    default: "warimeshi - 割り勘計算アプリ",
    template: "%s | warimeshi",
  },
  description: "飲み会の割り勘・注文管理とタクシー/代行料金計算を支援する無料アプリ。グループで注文を共有し、公平に割り勘できます。",
  authors: [{ name: "warimeshi" }],
  creator: "warimeshi",
  metadataBase: new URL("https://warimeshi.com"),
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
    type: "website",
    locale: "ja_JP",
    url: "https://warimeshi.com",
    siteName: "warimeshi",
    title: "warimeshi - 割り勘計算アプリ",
    description: "飲み会の割り勘・注文管理とタクシー/代行料金計算を支援する無料アプリ",
  },
  twitter: {
    card: "summary_large_image",
    images: ["/opengraph-image"],
    title: "warimeshi - 割り勘計算アプリ",
    description: "飲み会の割り勘・注文管理とタクシー/代行料金計算を支援する無料アプリ",
  },
  manifest: "/manifest.json",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }],
    apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fffefa",
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined
  const enableAnalytics = process.env.NEXT_PUBLIC_VERCEL_ANALYTICS === "1"
  // ホワイトリスト判定: "development" のときのみ SW を全削除する。本番は SW を有効化。
  const isDev = process.env.NODE_ENV === "development"

  return (
    <html lang="ja" className={inter.variable}>
      <body className="font-sans antialiased">
        <div className="site-body">{children}<SiteFooter /></div>
        <BottomTabBar />
        <Toaster position="top-center" richColors />
        {enableAnalytics ? <AnalyticsConsent /> : null}
        {isDev ? (
          // dev モード: 既存の Service Worker と Cache を消す。
          // next/script の beforeInteractive は CSP nonce のハイドレーション不整合を起こすので、
          // プレーンな <script> を使う。
          <script
            nonce={nonce}
            dangerouslySetInnerHTML={{
              __html: `(function(){
                if(!('serviceWorker' in navigator)) return;
                navigator.serviceWorker.getRegistrations().then(function(regs){
                  var hadAny = regs.length > 0;
                  Promise.all(regs.map(function(r){return r.unregister()})).then(function(){
                    if('caches' in window){
                      caches.keys().then(function(keys){
                        Promise.all(keys.map(function(k){return caches.delete(k)})).then(function(){
                          if(hadAny || keys.length){
                            if(!sessionStorage.getItem('__sw_cleared__')){
                              sessionStorage.setItem('__sw_cleared__','1');
                              location.reload();
                            }
                          }
                        });
                      });
                    }
                  });
                });
              })();`,
            }}
          />
        ) : (
          <Script id="sw-register" nonce={nonce} strategy="afterInteractive">
            {`if('serviceWorker' in navigator){
              if(localStorage.getItem('sw-disabled')==='1'){
                navigator.serviceWorker.getRegistrations().then(function(regs){
                  regs.forEach(function(r){r.unregister()})
                })
              }else{
                navigator.serviceWorker.register('/sw.js').catch(function(){})
              }
            }`}
          </Script>
        )}
      </body>
    </html>
  )
}
