import type { Metadata } from "next"

export function publicPage(path: string, title: string, description: string): Metadata {
  const images = [{ url: "/opengraph-image", width: 1200, height: 630 }]
  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      type: "website",
      locale: "ja_JP",
      siteName: "warimeshi",
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  }
}

export function privatePage(title: string): Metadata {
  return {
    title,
    robots: { index: false, follow: false },
    alternates: { canonical: null },
    openGraph: null,
    twitter: null,
  }
}
