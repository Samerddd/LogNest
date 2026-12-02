import { endSession, startSession } from "@/lib/auth";
import { handle, readJson, requireSameOrigin } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validators";

export function POST(request: Request) {
  return handle(async () => {
    requireSameOrigin(request);
    const { password } = await readJson(request, loginSchema, 4_096);
    await rateLimit("operator-login", 20);
    await startSession(password, process.env.VERCEL === "1" || new URL(request.url).protocol === "https:" || request.headers.get("origin")?.startsWith("https:") === true);
    return new Response(null, { status: 204 });
  });
}

export function DELETE(request: Request) {
  return handle(async () => {
    requireSameOrigin(request);
    await endSession();
    return new Response(null, { status: 204 });
  });
}
