import { requireAccess, requireProject } from "@/lib/auth";
import { handle } from "@/lib/http";
import { listLogs } from "@/lib/logs";
import { logsQuerySchema } from "@/lib/validators";

export function GET(request: Request) {
  return handle(async () => {
    const access = await requireAccess();
    const query = logsQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    await requireProject(access, query.projectId);
    return Response.json(await listLogs(query), { headers: { "Cache-Control": "private, no-store" } });
  });
}
