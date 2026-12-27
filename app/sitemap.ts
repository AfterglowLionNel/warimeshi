import type { MetadataRoute } from "next"
import { SITE_URL } from "@/lib/site"
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [
    "/",
    "/solo",
    "/group",
    "/taxi",
    "/calc",
    "/menu",
    "/guide",
    "/guide/ai",
    "/contact",
  ]
  return paths.map(path => ({ url: new URL(path, SITE_URL).href }))
}
