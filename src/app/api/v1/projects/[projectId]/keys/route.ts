import { randomBytes } from "node:crypto";
import { z } from "zod";
import { digest, requireAccess, requireProject } from "@/lib/auth";
import { db } from "@/lib/db";
import { ApiError, handle, readJson, requireSameOrigin } from "@/lib/http";
import { apiKeySchema } from "@/lib/validators";

type Context = { params: Promise<{ projectId: string }> };

export function POST(request: Request, context: Context) {
  return handle(async () => {
    requireSameOrigin(request);
    const access = await requireAccess(true);
    const projectId = z.uuid().parse((await context.params).projectId);
    await requireProject(access, projectId, true);
    const { name } = await readJson(request, apiKeySchema, 2_048);
    const secret = `lnk_${randomBytes(32).toString("base64url")}`;
    const key = await db().apiKey.create({
      data: { projectId, name, prefix: secret.slice(0, 12), keyHash: digest(secret) },
      select: { id: true, name: true, prefix: true },
    });
    return Response.json({ ...key, secret }, { status: 201, headers: { "Cache-Control": "no-store" } });
  });
}

export function GET(_request: Request, context: Context) {
  return handle(async () => {
    const access = await requireAccess(true);
    const projectId = z.uuid().parse((await context.params).projectId);
    await requireProject(access, projectId, true);
    const keys = await db().apiKey.findMany({
      where: { projectId },
      select: { id: true, name: true, prefix: true, createdAt: true, revokedAt: true },
      orderBy: { createdAt: "desc" },
    });
    return Response.json({ keys }, { headers: { "Cache-Control": "private, no-store" } });
  });
}

export function DELETE(request: Request, context: Context) {
  return handle(async () => {
    requireSameOrigin(request);
    const access = await requireAccess(true);
    const projectId = z.uuid().parse((await context.params).projectId);
    await requireProject(access, projectId, true);
    const id = z.uuid().parse(new URL(request.url).searchParams.get("id"));
    const result = await db().apiKey.updateMany({ where: { id, projectId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!result.count) throw new ApiError(404, "key_not_found", "Active API key not found.");
    return new Response(null, { status: 204 });
  });
}
