import "server-only";
import { z } from "zod";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly headers?: HeadersInit) {
    super(message);
  }
}

export async function handle(action: () => Promise<Response>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof ApiError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers: error.headers });
    }
    if (error instanceof z.ZodError) {
      return Response.json({ error: { code: "validation_failed", message: "Invalid request.", issues: error.issues.map(({ path, message }) => ({ path, message })) } }, { status: 400 });
    }
    const incident = crypto.randomUUID();
    // Database diagnostics can include log content and connection details.
    console.error("LogNest request failed", incident, error instanceof Error ? error.name : typeof error);
    return Response.json({ error: { code: "internal_error", message: "Request failed.", incident } }, { status: 500 });
  }
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>, maxBytes = 65_536): Promise<T> {
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "unsupported_media_type", "Send application/json.");
  }
  if (!request.body) throw new ApiError(400, "invalid_json", "A JSON body is required.");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new ApiError(413, "payload_too_large", "Request body exceeds the size limit.");
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "invalid_json", "Request body is invalid.");
  } finally {
    reader.releaseLock();
  }
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new ApiError(400, "invalid_json", "Request body is invalid.");
  }
  const pending = [{ value: data, depth: 0 }];
  while (pending.length > 0) {
    const item = pending.pop()!;
    if (item.depth > 24) throw new ApiError(400, "json_too_deep", "JSON nesting exceeds 24 levels.");
    if (item.value !== null && typeof item.value === "object") {
      for (const nested of Object.values(item.value)) pending.push({ value: nested, depth: item.depth + 1 });
    }
  }
  return schema.parse(data);
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const protocol = process.env.VERCEL === "1" || request.headers.get("x-forwarded-proto") === "https"
    ? "https:"
    : new URL(request.url).protocol;
  // Next can construct request.url with "localhost" while the browser uses 127.0.0.1.
  if (!host || !origin || origin !== `${protocol}//${host}`) {
    throw new ApiError(403, "origin_denied", "Request origin is not allowed.");
  }
}
