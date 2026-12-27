export const SITE_URL = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://warimeshi.com").origin
export const PUBLIC_PATHS = [
  "/",
  "/calc",
  "/taxi",
  "/solo",
  "/menu",
  "/privacy",
  "/guide",
  "/contact",
] as const
