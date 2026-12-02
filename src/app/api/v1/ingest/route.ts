import { digest } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError, handle, readJson } from "@/lib/http";
import { storeLog } from "@/lib/logs";
import { rateLimit } from "@/lib/rate-limit";
import { ingestSchema } from "@/lib/validators";
import { demoProjectId } from "@/lib/workspaces";

export const runtime = "nodejs";

export function POST(request: Request) {
  const startedAt = Date.now();
  return handle(async () => {
    const secret = request.headers.get("x-api-key");
    if (!secret || !/^lnk_[\w-]{43}$/.test(secret)) throw new ApiError(401, "invalid_api_key", "Invalid API key.");
    const key = await db().apiKey.findUnique({ where: { keyHash: digest(secret) }, select: { id: true, projectId: true, revokedAt: true } });
    if (!key || key.revokedAt || key.projectId === demoProjectId) throw new ApiError(401, "invalid_api_key", "Invalid API key.");
    await rateLimit(`ingest:${key.id}`, env().LOGNEST_INGEST_LIMIT);
    const data = await readJson(request, ingestSchema);
    return Response.json(await storeLog(key.projectId, data, startedAt), { status: 201 });
  });
}
