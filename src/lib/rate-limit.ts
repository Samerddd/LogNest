import "server-only";
import { randomUUID } from "node:crypto";
import { evalRedis } from "./redis";
import { ApiError } from "./http";
import { z } from "zod";

// Redis time and a single script keep concurrent functions on the same window.
const slidingWindow = `
local t = redis.call("TIME")
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local window = tonumber(ARGV[1])
redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", now - window)
if redis.call("ZCARD", KEYS[1]) >= tonumber(ARGV[2]) then
  local oldest = redis.call("ZRANGE", KEYS[1], 0, 0, "WITHSCORES")
  return math.max(1, math.ceil((tonumber(oldest[2]) + window - now) / 1000))
end
redis.call("ZADD", KEYS[1], now, ARGV[3])
redis.call("PEXPIRE", KEYS[1], window)
return 0
`;

export async function rateLimit(scope: string, limit: number, windowMs = 60_000) {
  let retry: number;
  try {
    retry = z.coerce.number().int().nonnegative().parse(
      await evalRedis(slidingWindow, `lognest:limit:${scope}`, [String(windowMs), String(limit), randomUUID()]),
    );
  } catch {
    throw new ApiError(503, "rate_limiter_unavailable", "Request limit service is unavailable.", { "Retry-After": "5" });
  }
  if (retry > 0) {
    throw new ApiError(429, "rate_limited", "Too many requests.", { "Retry-After": String(retry) });
  }
}
