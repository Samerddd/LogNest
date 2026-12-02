import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { env } from "./env";
import { ApiError } from "./http";
import { demoProjectId, privateWorkspaceId } from "./workspaces";
import { db } from "./db";

const cookie = "lognest_session";
const lifetime = 8 * 60 * 60;
const operatorId = "e2438e0e-dbde-4194-9e79-aa661028afdb";
export type Access = "operator" | "demo";

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function signature(payload: string) {
  // Password rotation invalidates active sessions even if the signing key stays the same.
  return createHmac("sha256", env().LOGNEST_SESSION_SECRET)
    .update(`${payload}:${digest(env().LOGNEST_ADMIN_PASSWORD)}`).digest("hex");
}

export async function getAccess(): Promise<Access | null> {
  const token = (await cookies()).get(cookie)?.value;
  if (token && /^\d{10}\.[a-f0-9]{64}$/.test(token)) {
    const [expires, mac] = token.split(".");
    if (Number(expires) > Math.floor(Date.now() / 1_000) &&
        timingSafeEqual(Buffer.from(mac, "hex"), Buffer.from(signature(expires), "hex"))) return "operator";
  }
  return env().LOGNEST_PUBLIC_DEMO === "true" ? "demo" : null;
}

export async function requireAccess(operator = false) {
  const access = await getAccess();
  if (!access) throw new ApiError(401, "sign_in_required", "Sign in to continue.");
  if (operator && access !== "operator") throw new ApiError(403, "operator_required", "Operator access is required.");
  return access;
}

export async function startSession(password: string, secure: boolean) {
  if (!timingSafeEqual(Buffer.from(digest(password), "hex"), Buffer.from(digest(env().LOGNEST_ADMIN_PASSWORD), "hex"))) {
    throw new ApiError(401, "invalid_credentials", "Incorrect password.");
  }
  await db().$transaction(async (tx) => {
    await tx.user.upsert({ where: { id: operatorId }, update: {}, create: { id: operatorId } });
    await tx.workspace.upsert({
      where: { id: privateWorkspaceId }, update: {},
      create: { id: privateWorkspaceId, name: "Projects" },
    });
    await tx.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId: privateWorkspaceId, userId: operatorId } },
      update: {},
      create: { workspaceId: privateWorkspaceId, userId: operatorId, role: "OWNER" },
    });
  });
  const expires = String(Math.floor(Date.now() / 1_000) + lifetime);
  (await cookies()).set(cookie, `${expires}.${signature(expires)}`, {
    httpOnly: true, secure, sameSite: "strict", path: "/", maxAge: lifetime,
  });
}

export async function endSession() {
  (await cookies()).delete(cookie);
}

export function projectScope(access: Access) {
  if (access === "demo") return { id: demoProjectId };
  return { OR: [{ workspaceId: privateWorkspaceId }, { id: demoProjectId }] };
}

export async function requireProject(access: Access, id: string, writable = false) {
  const scope = writable ? { workspaceId: privateWorkspaceId } : projectScope(access);
  if ((writable && access !== "operator") || !await db().project.findFirst({ where: { AND: [{ id }, scope] }, select: { id: true } })) {
    throw new ApiError(404, "project_not_found", "Project not found.");
  }
}
