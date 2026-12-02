import { z } from "zod";

export const levels = ["INFO", "WARN", "ERROR", "FATAL"] as const;
export const levelSchema = z.enum(levels);
export type Level = z.infer<typeof levelSchema>;
const text = (limit: number) => z.string().trim().min(1).max(limit);
const safeHeaders = new Set(["content-type", "user-agent", "x-request-id", "traceparent"]);

export const ingestSchema = z.strictObject({
  level: levelSchema,
  message: text(8_000),
  service: text(100),
  metadata: z.record(z.string().max(128), z.json()).default({}),
  timestamp: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  stackTrace: z.string().max(16_000).optional(),
  headers: z.record(z.string().max(100), z.string().max(2_000)).optional().transform((headers) =>
    Object.fromEntries(Object.entries(headers ?? {}).flatMap(([key, value]) =>
      safeHeaders.has(key.toLowerCase()) ? [[key.toLowerCase(), value]] : [],
    )),
  ),
});

export const logsQuerySchema = z.object({
  projectId: z.uuid(),
  level: levelSchema.optional(),
  service: text(100).optional(),
  q: text(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(128).optional(),
});
export const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);
export const projectSchema = z.strictObject({ name: text(100) });
export const apiKeySchema = z.strictObject({ name: text(100) });
export const loginSchema = z.strictObject({ password: z.string().min(1).max(1_024) });
export const simulatorSchema = z.strictObject({ projectId: z.uuid(), level: z.enum(["INFO", "ERROR"]) });
