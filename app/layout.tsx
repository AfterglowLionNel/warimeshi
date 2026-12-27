import type React from "react"
import type { Metadata, Viewport } from "next"
import { SITE_URL } from "@/lib/site"
import { headers } from "next/headers"
import { Inter } from "next/font/google"
import { AnalyticsConsent } from "@/components/layout/analytics-consent"
import { Toaster } from "@/components/ui/sonner"
import { BottomTabBar } from "@/components/layout/bottom-tab-bar"
import { SiteFooter } from "@/components/layout/site-footer"
import { HeaderIdentity } from "@/components/layout/header-tools"
import { indexIdentity } from "@/lib/services/table-index"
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
  description:
    "飲み会の注文をみんなで記録して、誰が誰にいくら払うか確認できます。タクシー割り勘とAIアプリからの注文登録にも対応。",
  authors: [{ name: "warimeshi" }],
  creator: "warimeshi",
  metadataBase: new URL(SITE_URL),
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
    type: "website",
    locale: "ja_JP",
    url: SITE_URL,
    siteName: "warimeshi",
    title: "warimeshi - 割り勘計算アプリ",
    description: "飲み会やタクシーの割り勘と、AIでの注文記録に対応。",
  },
  twitter: {
    card: "summary_large_image",
    images: ["/opengraph-image"],
    title: "warimeshi - 割り勘計算アプリ",
    description: "飲み会やタクシーの割り勘と、AIでの注文記録に対応。",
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
  viewportFit: "cover",
  themeColor: "#fffefa",
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined
  const { accountId } = await indexIdentity()
  const enableAnalytics = process.env.NEXT_PUBLIC_VERCEL_ANALYTICS === "1"
  const isDev = process.env.NODE_ENV === "development"

  return (
    <html lang="ja" className={inter.variable}>
      <body className="font-sans antialiased">
        <div className="site-body">
          <noscript>
            <p className="site-width note py-3">
              注文の記録、割り勘の計算、ログインにはJavaScriptを有効にしてください。
            </p>
          </noscript>
          <HeaderIdentity signedIn={!!accountId}>{children}</HeaderIdentity>
          {enableAnalytics ? <AnalyticsConsent /> : null}
          <SiteFooter />
        </div>
        <BottomTabBar />
        <Toaster position="top-center" richColors />
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `(async function(){
            if (!("serviceWorker" in navigator)) return;
            var dev = ${isDev};
            var disabled = dev;
            try { disabled = dev || localStorage.getItem("sw-disabled") === "1"; }
            catch { disabled = true; }
            if (!disabled) {
              await navigator.serviceWorker.register("/sw.js");
              return;
            }
            var reg = await navigator.serviceWorker.getRegistration("/");
            var script = reg && (reg.active || reg.waiting || reg.installing);
            var removed = script && new URL(script.scriptURL).pathname === "/sw.js" && await reg.unregister();
            if ("caches" in window) {
              var names = await caches.keys();
              await Promise.all(names.filter(function(k){return k.startsWith("warimeshi-")}).map(function(k){return caches.delete(k)}));
            }
            if (dev && removed && navigator.serviceWorker.controller) location.reload();
          })().catch(function(){});`,
          }}
        />
      </body>
    </html>
  )
}
