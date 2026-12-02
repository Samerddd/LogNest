import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { ApiError, handle, readJson, requireSameOrigin } from "@/lib/http";
import { projectSchema } from "@/lib/validators";
import { privateWorkspaceId } from "@/lib/workspaces";
import { Prisma } from "@/generated/prisma/client";

export function POST(request: Request) {
  return handle(async () => {
    requireSameOrigin(request);
    await requireAccess(true);
    const { name } = await readJson(request, projectSchema, 2_048);
    try {
      const project = await db().project.create({ data: { name, workspaceId: privateWorkspaceId }, select: { id: true, name: true } });
      return Response.json(project, { status: 201 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ApiError(409, "project_exists", "A project with that name already exists.");
      }
      throw error;
    }
  });
}
