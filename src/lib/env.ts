import "server-only";
import { z } from "zod";

const optional = (value: unknown) => value === "" ? undefined : value;
const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  REDIS_URL: z.preprocess(optional, z.url({ protocol: /^rediss?$/ }).optional()),
  UPSTASH_REDIS_REST_URL: z.preprocess(optional, z.url({ protocol: /^https$/ }).optional()),
  UPSTASH_REDIS_REST_TOKEN: z.preprocess(optional, z.string().min(1).optional()),
  LOGNEST_ADMIN_PASSWORD: z.string().min(16),
  LOGNEST_SESSION_SECRET: z.string().min(32),
  LOGNEST_PUBLIC_DEMO: z.enum(["true", "false"]).default("false"),
  LOGNEST_INGEST_LIMIT: z.coerce.number().int().min(1).max(10_000).default(600),
  DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(30).default(3),
}).superRefine((config, context) => {
  const rest = Boolean(config.UPSTASH_REDIS_REST_URL && config.UPSTASH_REDIS_REST_TOKEN);
  const incomplete = Boolean(config.UPSTASH_REDIS_REST_URL) !== Boolean(config.UPSTASH_REDIS_REST_TOKEN);
  if (incomplete || rest === Boolean(config.REDIS_URL)) {
    context.addIssue({ code: "custom", path: ["REDIS_URL"], message: "Configure one complete Redis backend." });
  }
  if (process.env.VERCEL === "1" && !rest) {
    context.addIssue({ code: "custom", path: ["UPSTASH_REDIS_REST_URL"], message: "Vercel requires the REST backend." });
  }
});

let config: z.infer<typeof schema> | undefined;

export function env() {
  if (config) return config;
  const result = schema.safeParse(process.env);
  if (!result.success) {
    throw new Error("Invalid LogNest configuration: " + result.error.issues.map((issue) => issue.path.join(".")).join(", "));
  }
  config = result.data;
  return config;
}
