import type React from "react"
import type { Metadata, Viewport } from "next"
import { headers } from "next/headers"
import Script from "next/script"
import { Zen_Kaku_Gothic_New, Inter } from "next/font/google"
import { AnalyticsConsent } from "@/components/layout/analytics-consent"
import { SiteFooter } from "@/components/layout/site-footer"
import { SITE_URL } from "@/lib/site"
import { Toaster } from "@/components/ui/sonner"
import { BottomTabBar } from "@/components/layout/bottom-tab-bar"
import "./globals.css"

const zenKakuGothicNew = Zen_Kaku_Gothic_New({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-zen-kaku",
  display: "swap",
  preload: false,
})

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
  keywords: ["割り勘", "割り勘アプリ", "飲み会", "幹事", "注文管理", "タクシー料金", "代行料金", "計算", "無料"],
  authors: [{ name: "warimeshi" }],
  creator: "warimeshi",
  metadataBase: new URL(SITE_URL),
  openGraph: {
    type: "website",
    locale: "ja_JP",
    url: SITE_URL,
    siteName: "warimeshi",
    title: "warimeshi - 割り勘計算アプリ",
    description: "飲み会の割り勘・注文管理とタクシー/代行料金計算を支援する無料アプリ",
  },
  twitter: {
    card: "summary_large_image",
    title: "warimeshi - 割り勘計算アプリ",
    description: "飲み会の割り勘・注文管理とタクシー/代行料金計算を支援する無料アプリ",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  manifest: "/manifest.json",
  icons: {
    icon: [
      {
        url: "/icon-light-32x32.png",
        media: "(prefers-color-scheme: light)",
      },
      {
        url: "/icon-dark-32x32.png",
        media: "(prefers-color-scheme: dark)",
      },
      {
        url: "/icon.svg",
        type: "image/svg+xml",
      },
    ],
    apple: "/apple-icon.png",
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F97316",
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

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: "warimeshi",
        description: "飲み会の割り勘・注文管理とタクシー/代行料金計算を支援する無料アプリ",
        inLanguage: "ja",
      },
      {
        "@type": "WebApplication",
        "@id": `${SITE_URL}/#app`,
        name: "warimeshi",
        url: SITE_URL,
        applicationCategory: "UtilityApplication",
        operatingSystem: "All",
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "JPY",
        },
        description: "飲み会の割り勘・注文管理とタクシー/代行料金計算を支援する無料アプリ",
      },
    ],
  }

  return (
    <html lang="ja" className={`${zenKakuGothicNew.variable} ${inter.variable}`}>
      <body className="font-sans antialiased">
        <script
          suppressHydrationWarning
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <a href="#main-content" className="wm-skip-link">本文へ移動</a>
        <div id="main-content" tabIndex={-1} className="pb-[calc(76px+env(safe-area-inset-bottom))] md:pb-0">{children}<SiteFooter />{enableAnalytics ? <AnalyticsConsent /> : null}</div>
        <BottomTabBar />
        <Toaster position="top-center" richColors />
        {isDev ? (
          // dev モード: 既存の Service Worker と Cache を消す。
          // next/script の beforeInteractive は CSP nonce のハイドレーション不整合を起こすので、
          // プレーンな <script> を使う。
          <script
            suppressHydrationWarning
            nonce={nonce}
            dangerouslySetInnerHTML={{
              __html: `(function(){
                if(!('serviceWorker' in navigator)) return;
                navigator.serviceWorker.getRegistrations().then(function(regs){
                  var hadAny = regs.length > 0;
                  Promise.all(regs.map(function(r){return r.unregister()})).then(function(){
                    if('caches' in window){
                      caches.keys().then(function(keys){
                        Promise.all(keys.filter(function(k){return k.indexOf('warimeshi-')===0}).map(function(k){return caches.delete(k)})).then(function(){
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
