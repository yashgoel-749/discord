import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import {
  RequestAdmission,
  requestPolicies,
  trustedClientAddress,
  type RequestPolicy,
} from "@/lib/request-admission";
import { checkBodyHeaders } from "@/lib/request-body";
import { database } from "./db";
import { checkOrigin, failure, HttpError } from "./http";

const admission = new RequestAdmission();
let nextCleanup = 0;

export function clientAddress(request: Request) {
  return trustedClientAddress(request.headers, {
    vercel: process.env.VERCEL === "1",
    trustReverseProxy: process.env.TRUST_REVERSE_PROXY === "1",
  });
}

export async function limitRequests(policy: RequestPolicy, subject: string) {
  if (!process.env.DATABASE_URL) return;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("Authentication secret is not configured");
  const key = createHmac("sha256", secret)
    .update(JSON.stringify([policy, subject]))
    .digest("hex");
  const db = database();
  if (Date.now() >= nextCleanup) {
    nextCleanup = Date.now() + 60000;
    await db.query(
      `DELETE FROM api_request_limits WHERE key IN (SELECT key FROM api_request_limits WHERE window_start<now()-interval '1 hour' ORDER BY window_start LIMIT 1000)`,
    );
  }
  const result = await db.query(
    `INSERT INTO api_request_limits(key,window_start,count) VALUES($1,clock_timestamp(),1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN api_request_limits.window_start<=clock_timestamp()-interval '1 minute' THEN 1 ELSE LEAST(api_request_limits.count+1,$2+1) END,window_start=CASE WHEN api_request_limits.window_start<=clock_timestamp()-interval '1 minute' THEN clock_timestamp() ELSE api_request_limits.window_start END RETURNING count,GREATEST(1,ceil(extract(epoch FROM (window_start+interval '1 minute'-clock_timestamp()))))::int AS retry_after`,
    [key, requestPolicies[policy]],
  );
  const { count, retry_after: retryAfter } = z
    .object({ count: z.number().int(), retry_after: z.number().int().min(1).max(60) })
    .parse(result.rows[0]);
  if (count > requestPolicies[policy])
    throw new HttpError(429, "Too many requests. Please wait before trying again.", retryAfter);
}

export async function protectRequest(request: Request, handler: () => Promise<Response>) {
  let release: (() => void) | undefined;
  try {
    if (request.url.length > 2048) throw new HttpError(414, "Request URL is too long");
    if ((request.headers.get("cookie")?.length ?? 0) > 8192)
      throw new HttpError(431, "Request headers are too large");
    let headerBytes = 0;
    for (const [name, value] of request.headers)
      headerBytes += name.length + Buffer.byteLength(value);
    if (headerBytes > 16384) throw new HttpError(431, "Request headers are too large");
    const path = new URL(request.url).pathname.replace(/\/+$/, "");
    if (path.includes("%")) throw new HttpError(400, "Encoded API paths are not supported");
    checkBodyHeaders(request);
    if (request.method === "POST") checkOrigin(request);
    const address = clientAddress(request);
    const slot = admission.enter(address);
    if (slot.kind !== "allowed")
      throw new HttpError(
        slot.kind === "limited" ? 429 : 503,
        "The service is busy. Please try again shortly.",
        slot.retryAfter,
      );
    release = slot.release;
    await limitRequests("network", address);
    if (
      request.method === "POST" &&
      (path.endsWith("/sign-in/email") || path.endsWith("/sign-up/email"))
    )
      await limitRequests("credentials", address);
    const response = await handler();
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return failure(error);
  } finally {
    release?.();
  }
}
