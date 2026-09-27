import { z } from "zod"

export const menuItemInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  unitPrice: z.number().int().min(0).max(10_000_000),
}).strict()

export const extractionSchema = z.object({
  items: z.array(z.object({
    name: z.string().trim().min(1).max(200),
    unitPrice: z.number().int().min(0).max(10_000_000).nullable(),
    taxMode: z.enum(["included", "excluded", "unknown"]),
    note: z.string().max(300),
  }).strict()).max(300),
}).strict()

export type MenuExtraction = z.infer<typeof extractionSchema>
export type MenuItem = z.infer<typeof menuItemInputSchema> & { id: string; version: number }
export type MenuImage = { mimeType: "image/jpeg" | "image/png" | "image/webp"; dataBase64: string }
