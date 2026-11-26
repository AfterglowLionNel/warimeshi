import type { MetadataRoute } from "next"
import { SITE_URL } from "@/lib/site"

export default function robots(): MetadataRoute.Robots {
  // Crawlers must be able to see noindex on internal pages. Authorization protects the content.
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/auth/", "/settings"] }, sitemap: `${SITE_URL}/sitemap.xml` }
}
