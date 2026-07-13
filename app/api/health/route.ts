import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const headers = {
  "Cache-Control": "no-store, max-age=0, must-revalidate",
  "Content-Type": "text/plain; charset=utf-8",
};

export async function GET() {
  try {
    await db.execute(sql`select 1 as health`);
    return new Response("healthy\n", { status: 200, headers });
  } catch {
    return new Response("unhealthy\n", { status: 503, headers });
  }
}
