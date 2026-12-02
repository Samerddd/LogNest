import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { demoWorkspaceId, demoProjectId } from "../src/lib/workspaces";

const demo = {
  workspaceId: demoWorkspaceId,
  projectId: demoProjectId,
};

type Fixture = Pick<
  Prisma.LogCreateManyInput,
  "level" | "service" | "message" | "metadata" | "stackTrace" | "headers"
>;

const fixtures: readonly Fixture[] = [
  {
    level: "INFO",
    service: "gateway",
    message: "Checkout request completed",
    metadata: { method: "POST", route: "/checkout", status: 201, durationMs: 83 },
    headers: { "content-type": "application/json" },
  },
  {
    level: "INFO",
    service: "payment-api",
    message: "Payment intent captured",
    metadata: { provider: "stripe", amountMinor: 4999, currency: "USD" },
  },
  {
    level: "WARN",
    service: "orders-api",
    message: "Database connection pool nearing capacity",
    metadata: { pool: "primary", active: 19, max: 20, queued: 4 },
  },
  {
    level: "INFO",
    service: "inventory",
    message: "Stock reservation persisted",
    metadata: { warehouse: "eu-west-1", itemCount: 2, ttlSeconds: 900 },
  },
  {
    level: "ERROR",
    service: "payment-api",
    message: "Stripe webhook processing timed out",
    metadata: { event: "payment_intent.succeeded", timeoutMs: 5000, retryAttempt: 2 },
    stackTrace: "TimeoutError: webhook processing exceeded 5000ms\n    at handleStripeEvent (src/webhooks/stripe.ts:84:13)",
    headers: { "content-type": "application/json", "user-agent": "Stripe/1.0" },
  },
  {
    level: "INFO",
    service: "notification-worker",
    message: "Order confirmation delivered",
    metadata: { channel: "email", template: "order-confirmation", queueLagMs: 241 },
  },
  {
    level: "WARN",
    service: "auth-service",
    message: "Access token rejected because the JWT expired",
    metadata: { code: "JWT_EXPIRED", expiredBySeconds: 124, status: 401 },
  },
  {
    level: "INFO",
    service: "gateway",
    message: "Catalog cache hit",
    metadata: { route: "/catalog", cache: "redis", durationMs: 5 },
  },
  {
    level: "INFO",
    service: "orders-api",
    message: "Order status transitioned to fulfilled",
    metadata: { previous: "packed", current: "fulfilled" },
  },
  {
    level: "INFO",
    service: "auth-service",
    message: "Session refreshed",
    metadata: { method: "refresh_token", durationMs: 22 },
  },
];

const connectionStringSchema = z.url({ protocol: /^postgres(?:ql)?$/ });

async function seed() {
  const connectionString = connectionStringSchema.parse(
    process.env.DIRECT_URL || process.env.DATABASE_URL,
  );
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString, max: 1, connectionTimeoutMillis: 5_000 }),
  });

  try {
    const now = Date.now();
    const logs: Prisma.LogCreateManyInput[] = Array.from({ length: 50 }, (_, index) => {
      // Uneven spacing gives the time series quiet periods and bursts within the last 24 hours.
      const ageMs = (5 + index * 24 + ((index * index * 7) % 45)) * 60_000;
      const createdAt = new Date(now - ageMs);
      const fixture: Fixture = index === 28
        ? {
            level: "FATAL",
            service: "notification-worker",
            message: "Worker stopped after losing its queue connection",
            metadata: { queue: "notifications", attempts: 8, reason: "ECONNRESET" },
            stackTrace: "QueueUnavailableError: retry budget exhausted\n    at runWorker (src/worker.ts:61:9)",
          }
        : fixtures[index % fixtures.length];

      return {
        ...fixture,
        id: `b5ca1299-1aaf-4ad7-b4c6-${String(index + 1).padStart(12, "0")}`,
        projectId: demo.projectId,
        createdAt,
        timestamp: new Date(createdAt.getTime() - 50 - index * 13),
        ingestionLatencyMs: 10 + ((index * 37) % 116) + (fixture.level === "FATAL" ? 175 : 0),
      };
    });

    const inserted = await prisma.$transaction(async (tx) => {
      await tx.workspace.upsert({
        where: { id: demo.workspaceId },
        update: {},
        create: { id: demo.workspaceId, name: "Demo Workspace" },
      });
      await tx.project.upsert({
        where: { id: demo.projectId },
        update: {},
        create: { id: demo.projectId, workspaceId: demo.workspaceId, name: "Commerce Platform" },
      });
      // Stable IDs make retries safe and preserve historical timestamps on repeat runs.
      return tx.log.createMany({ data: logs, skipDuplicates: true });
    });

    console.info(`Demo project ready. Inserted ${inserted.count} log(s).`);
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error: unknown) => {
  const code = error instanceof z.ZodError
    ? "Set DIRECT_URL or DATABASE_URL to a PostgreSQL connection URL."
    : "Check database connectivity and apply the migrations before seeding.";
  console.error(`LogNest seed failed. ${code}`);
  process.exitCode = 1;
});
