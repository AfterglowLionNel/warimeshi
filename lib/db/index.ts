import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL!;

// For query purposes
export const queryClient = postgres(connectionString, { max: Number(process.env.DB_POOL_MAX) || 10 });
export const db = drizzle(queryClient, { schema });

// For migrations (single connection)
export const migrationClient = postgres(connectionString, { max: 1 });

// Re-export schema for convenience
export * from "./schema";
