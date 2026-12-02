import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { cursorSchema, ingestSchema, levels, logsQuerySchema, type Level } from "./validators";
import { ApiError } from "./http";
import { db } from "./db";
import { projectScope, type Access } from "./auth";

export async function storeLog(projectId: string, data: z.output<typeof ingestSchema>, startedAt: number) {
  const rows = await db().$queryRaw<{ id: string; createdAt: Date }[]>`
    INSERT INTO "Log" (id, "projectId", level, message, service, metadata, "stackTrace", headers, timestamp, "createdAt", "ingestionLatencyMs")
    SELECT ${crypto.randomUUID()}::uuid, ${projectId}::uuid, ${data.level}::"LogLevel", ${data.message},
      ${data.service}, ${JSON.stringify(data.metadata)}::jsonb, ${data.stackTrace ?? null},
      ${Object.keys(data.headers).length ? JSON.stringify(data.headers) : null}::jsonb, ${data.timestamp},
      observed.at, GREATEST(0, (EXTRACT(EPOCH FROM observed.at) * 1000 - ${startedAt}::bigint))::int
    FROM (SELECT clock_timestamp() AS at) AS observed
    RETURNING id, "createdAt"
  `;
  return rows[0];
}

const logFields = {
  id: true, level: true, message: true, service: true, metadata: true,
  stackTrace: true, headers: true, timestamp: true, createdAt: true, ingestionLatencyMs: true,
} satisfies Prisma.LogSelect;
export type LogEntry = Prisma.LogGetPayload<{ select: typeof logFields }>;

function decodeCursor(value: string) {
  try {
    const [timestamp, id] = cursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
    return { timestamp: new Date(timestamp), id };
  } catch {
    throw new ApiError(400, "invalid_cursor", "Pagination cursor is invalid.");
  }
}

export async function listLogs(query: z.output<typeof logsQuerySchema>) {
  const { projectId, level, service, q, limit } = query;
  const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
  const rows = await db().$queryRaw<LogEntry[]>`
    SELECT id, level, message, service, metadata, "stackTrace", headers, timestamp, "createdAt", "ingestionLatencyMs"
    FROM "Log"
    WHERE "projectId" = ${projectId}::uuid
      ${level ? Prisma.sql`AND level = ${level}::"LogLevel"` : Prisma.empty}
      ${service ? Prisma.sql`AND service = ${service}` : Prisma.empty}
      ${q ? Prisma.sql`AND to_tsvector('simple'::regconfig, service || ' ' || message) @@ websearch_to_tsquery('simple'::regconfig, ${q})` : Prisma.empty}
      ${cursor ? Prisma.sql`AND ("createdAt", id) < (${cursor.timestamp}, ${cursor.id}::uuid)` : Prisma.empty}
    ORDER BY "createdAt" DESC, id DESC LIMIT ${limit + 1}
  `;
  const logs = rows.slice(0, limit);
  const last = logs.at(-1);
  const nextCursor = rows.length > limit && last
    ? Buffer.from(JSON.stringify([last.createdAt.toISOString(), last.id]), "utf8").toString("base64url")
    : null;
  return { logs, nextCursor };
}

type Totals = { total: number; errors: number; p95: number | null; activeProjects: number };
type Bucket = { hour: Date; level: Level; volume: number };

export async function getOverview(access: Access, projectId?: string) {
  const projects = await db().project.findMany({ where: projectScope(access), select: { id: true, name: true }, orderBy: { name: "asc" } });
  const selected = projectId ? projects.filter((project) => project.id === projectId) : projects;
  const now = new Date();
  const since = new Date(now.getTime() - 86_400_000);
  const firstHour = Math.floor(since.getTime() / 3_600_000) * 3_600_000;
  const series = Array.from({ length: 25 }, (_, index) => ({
    hour: new Date(firstHour + index * 3_600_000).toISOString(), INFO: 0, WARN: 0, ERROR: 0, FATAL: 0,
  }));
  let totals: Totals = { total: 0, errors: 0, p95: null, activeProjects: 0 };
  if (selected.length) {
    const filter = Prisma.sql`"projectId" IN (${Prisma.join(selected.map(({ id }) => Prisma.sql`${id}::uuid`))})
      AND "createdAt" BETWEEN ${since} AND ${now}`;
    const [summary, buckets] = await Promise.all([
      db().$queryRaw<Totals[]>`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE level IN ('ERROR', 'FATAL'))::int AS errors,
        round(percentile_cont(0.95) WITHIN GROUP (ORDER BY "ingestionLatencyMs"))::int AS p95,
        count(DISTINCT "projectId")::int AS "activeProjects"
        FROM "Log" WHERE ${filter}`,
      db().$queryRaw<Bucket[]>`SELECT date_trunc('hour', "createdAt", 'UTC') AS hour, level, count(*)::int AS volume
        FROM "Log" WHERE ${filter} GROUP BY 1, 2`,
    ]);
    totals = summary[0];
    for (const bucket of buckets) {
      const index = (bucket.hour.getTime() - firstHour) / 3_600_000;
      if (series[index] && levels.includes(bucket.level)) series[index][bucket.level] = bucket.volume;
    }
  }
  return { projects, totals, series };
}
