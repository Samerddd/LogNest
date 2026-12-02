import "server-only";
import { Redis as RestRedis } from "@upstash/redis";
import { Redis as TcpRedis } from "ioredis";
import { env } from "./env";

const clients = globalThis as typeof globalThis & { lognestRedis?: RestRedis | TcpRedis };

function redis() {
  if (clients.lognestRedis) return clients.lognestRedis;
  const { REDIS_URL, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN } = env();
  if (UPSTASH_REDIS_REST_URL && UPSTASH_REDIS_REST_TOKEN) {
    return clients.lognestRedis = new RestRedis({
      url: UPSTASH_REDIS_REST_URL,
      token: UPSTASH_REDIS_REST_TOKEN,
      automaticDeserialization: false,
      retry: false,
      signal: () => AbortSignal.timeout(3_000),
    });
  }
  const client = new TcpRedis(REDIS_URL!, {
    lazyConnect: true,
    connectTimeout: 3_000,
    commandTimeout: 3_000,
    maxRetriesPerRequest: 0,
    retryStrategy: (attempt) => Math.min(attempt * 250, 2_000),
  });
  client.on("error", () => {
    // Commands surface failures to callers without logging connection details.
  });
  return clients.lognestRedis = client;
}

export async function evalRedis(script: string, key: string, args: string[]): Promise<unknown> {
  const client = redis();
  return client instanceof TcpRedis ? client.eval(script, 1, key, ...args) : client.eval(script, [key], args);
}

export async function cacheOverview<T>(scope: string, refresh: boolean, load: () => Promise<T>): Promise<T> {
  const client = redis();
  const key = `lognest:overview:v1:${scope}`;
  if (!refresh) {
    const cached = await client.get(key).catch(() => null);
    if (typeof cached === "string") {
      try { return JSON.parse(cached) as T; } catch { /* Recompute a malformed cache entry. */ }
    }
  }
  const result = await load();
  const value = JSON.stringify(result);
  // PostgreSQL remains authoritative, so a cache write failure cannot fail a dashboard read.
  await (client instanceof TcpRedis ? client.set(key, value, "EX", 4) : client.set(key, value, { ex: 4 })).catch(() => {});
  return result;
}
