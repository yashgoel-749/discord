import "server-only";
import { z } from "zod";
import { auth } from "./auth";
import { HttpError } from "@/lib/http-error";
import { readJsonBody } from "@/lib/request-body";
export { HttpError } from "@/lib/http-error";

export async function actorSession(request: Request) {
  if (!process.env.DATABASE_URL)
    throw new HttpError(503, "Shared chat is not configured. Use the local demo.");
  const session = await auth().api.getSession({ headers: request.headers });
  if (!session) throw new HttpError(401, "Please sign in to continue");
  return { userId: session.user.id, sessionId: session.session.id };
}

export async function actor(request: Request) {
  return (await actorSession(request)).userId;
}

export function checkOrigin(request: Request) {
  const expected = process.env.APP_URL;
  if (!expected || request.headers.get("origin") !== new URL(expected).origin)
    throw new HttpError(403, "Request origin is not allowed");
}

export const readBody = readJsonBody;

export function failure(error: unknown) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  const databaseError = z.object({ code: z.enum(["57014", "55P03", "53300"]) }).safeParse(error);
  if (databaseError.success) {
    headers.set("Retry-After", "1");
    return Response.json(
      { error: "The service is busy. Please try again shortly." },
      { status: 503, headers },
    );
  }
  if (error instanceof HttpError && (error.retryAfter !== undefined || error.status === 429))
    headers.set("Retry-After", String(error.retryAfter ?? 60));
  if (error instanceof HttpError)
    return Response.json({ error: error.message }, { status: error.status, headers });
  if (error instanceof z.ZodError)
    return Response.json(
      { error: error.issues[0]?.message ?? "Invalid input" },
      { status: 400, headers },
    );
  console.error("relay.request_failed", {
    error: error instanceof Error ? error.message : "unknown",
  });
  return Response.json(
    { error: "Something went wrong. Please try again." },
    { status: 500, headers },
  );
}
