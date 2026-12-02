import { requireAccess, requireProject } from "@/lib/auth";
import { handle, readJson, requireSameOrigin } from "@/lib/http";
import { storeLog } from "@/lib/logs";
import { rateLimit } from "@/lib/rate-limit";
import { ingestSchema, simulatorSchema } from "@/lib/validators";

export function POST(request: Request) {
  const startedAt = Date.now();
  return handle(async () => {
    requireSameOrigin(request);
    const access = await requireAccess();
    const { projectId, level } = await readJson(request, simulatorSchema, 1_024);
    await requireProject(access, projectId);
    // Public visitors share a small fixed budget and can insert only these server-owned fixtures.
    await rateLimit(`simulator:${projectId}`, access === "demo" ? 12 : 60);
    const failed = level === "ERROR";
    const data = ingestSchema.parse({
      level,
      service: failed ? "payment-api" : "gateway",
      message: failed ? "Payment provider request timed out" : "Health check completed",
      metadata: failed ? { source: "simulator", provider: "stripe", timeoutMs: 5_000 } : { source: "simulator", status: 200 },
      timestamp: new Date().toISOString(),
      stackTrace: failed ? "TimeoutError: payment provider did not respond\n    at authorizePayment (src/payments/authorize.ts:48:11)" : undefined,
      headers: { "content-type": "application/json" },
    });
    return Response.json(await storeLog(projectId, data, startedAt), { status: 201 });
  });
}
