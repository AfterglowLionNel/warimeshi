import { z } from "zod"

export const menuItemInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  unitPrice: z.number().int().min(0).max(10_000_000),
}).strict()

export type MenuItem = z.infer<typeof menuItemInputSchema> & { id: string; version: number }
