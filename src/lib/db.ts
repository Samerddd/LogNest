import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

const clients = globalThis as typeof globalThis & { lognestPrisma?: PrismaClient };

export function db() {
  // Warm functions and development reloads reuse the same bounded pool.
  return clients.lognestPrisma ??= new PrismaClient({
    adapter: new PrismaPg({
      connectionString: env().DATABASE_URL,
      max: env().DATABASE_POOL_SIZE,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000,
    }),
  });
}
