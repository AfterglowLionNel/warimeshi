import type { Metadata } from "next"

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://warimeshi.com").replace(/\/$/, "")
export const PUBLIC_PATHS = ["/", "/calc", "/solo", "/taxi", "/privacy", "/contact"] as const

export function publicMetadata(path: typeof PUBLIC_PATHS[number], title: string, description: string): Metadata {
  return {
    title, description, alternates: { canonical: path },
    openGraph: { title, description, url: SITE_URL + path, type: "website", locale: "ja_JP", siteName: "warimeshi", images: [{ url: `${SITE_URL}/opengraph-image?v=20260909-orange`, width: 1200, height: 630, alt: "warimeshi — 金額と人数から、割り勘を計算・共有" }] },
    twitter: { card: "summary_large_image", title, description, images: [`${SITE_URL}/opengraph-image?v=20260909-orange`] },
  }
}
