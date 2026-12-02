import { requireAccess, requireProject } from "@/lib/auth";
import { handle } from "@/lib/http";
import { getOverview } from "@/lib/logs";
import { cacheOverview } from "@/lib/redis";
import { z } from "zod";

export function GET(request: Request) {
  return handle(async () => {
    const access = await requireAccess();
    const { projectId, refresh } = z.object({ projectId: z.uuid().optional(), refresh: z.literal("1").optional() })
      .parse(Object.fromEntries(new URL(request.url).searchParams));
    if (projectId) await requireProject(access, projectId);
    const overview = await cacheOverview(`${access}:${projectId ?? "all"}`, Boolean(refresh), () => getOverview(access, projectId));
    return Response.json(overview, { headers: { "Cache-Control": "private, no-store" } });
  });
}
