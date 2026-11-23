import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type pg from "pg";
import { requestPolicies, type RequestPolicy } from "../src/lib/request-admission";
import { stateSchema } from "../src/lib/model";

export async function checkRequestProtection({
  origin,
  secret,
  user,
  other,
  testDb,
}: {
  origin: string;
  secret: string;
  user: { id: string; cookie: string };
  other: { id: string; cookie: string };
  testDb: pg.Pool;
}) {
  const key = (policy: RequestPolicy, subject: string) =>
    createHmac("sha256", secret)
      .update(JSON.stringify([policy, subject]))
      .digest("hex");
  const quota = async (policy: RequestPolicy, subject: string, count: number) => {
    await testDb.query(
      `INSERT INTO api_request_limits(key,window_start,count) VALUES($1,now(),$2) ON CONFLICT(key) DO UPDATE SET count=$2,window_start=now()`,
      [key(policy, subject), count],
    );
  };
  const reset = (policy: RequestPolicy, subject: string) =>
    testDb.query("DELETE FROM api_request_limits WHERE key=$1", [key(policy, subject)]);
  const api = (
    path: string,
    cookie = user.cookie,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ) =>
    fetch(`${origin}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Cookie: cookie,
        ...(body === undefined ? {} : { Origin: origin, "Content-Type": "application/json" }),
        ...extraHeaders,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(20000),
    });
  const limited = async (response: Response) => {
    assert.equal(response.status, 429, await response.text());
    assert.match(response.headers.get("retry-after") ?? "", /^\d+$/);
    assert.ok(Number(response.headers.get("retry-after")) >= 1);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  };
  const totals = async () =>
    (await testDb.query("SELECT coalesce(sum(count),0)::int AS count FROM api_request_limits"))
      .rows[0].count;
  const before = await totals();
  assert.equal((await api(`/api/relay?padding=${"x".repeat(2100)}`)).status, 414);
  assert.equal((await api("/api/auth/%73ign-in/email", "", {})).status, 400);
  assert.equal((await api("/api/relay", "x".repeat(8200))).status, 431);
  assert.equal((await api("/api/relay", user.cookie, { padding: "x".repeat(21000) })).status, 413);
  assert.equal(
    (await api("/api/relay", user.cookie, {}, { Origin: "https://untrusted.example" })).status,
    403,
  );
  assert.equal(
    await totals(),
    before,
    "Invalid request headers are rejected before database admission",
  );

  await quota("reads", user.id, requestPolicies.reads - 1);
  const concurrent = await Promise.all([api("/api/relay"), api("/api/relay")]);
  assert.deepEqual(
    concurrent.map((response) => response.status).sort(),
    [200, 429],
    "Atomic limits admit only the final allowed request",
  );
  for (const response of concurrent) if (response.status === 429) await limited(response);
  await limited(await api("/api/voice?serverId=missing"));
  assert.equal(
    (await api("/api/relay", other.cookie)).status,
    200,
    "One abusive account does not consume another account's read quota",
  );
  await testDb.query(
    "UPDATE api_request_limits SET window_start=now()-interval '61 seconds' WHERE key=$1",
    [key("reads", user.id)],
  );
  assert.equal((await api("/api/relay")).status, 200, "Quotas recover after their time window");
  await quota("username", user.id, requestPolicies.username);
  await limited(await api("/api/username?username=alice.new"));
  assert.equal(
    (await api("/api/relay")).status,
    200,
    "Username abuse does not consume chat polling quotas",
  );
  await reset("username", user.id);
  await quota("voiceJoin", user.id, requestPolicies.voiceJoin);
  await limited(await api("/api/voice", user.cookie, { roomId: "missing" }));
  await reset("voiceJoin", user.id);
  const state = stateSchema.parse(await (await api("/api/relay")).json());
  assert.equal(
    (
      await api("/api/relay", user.cookie, {
        type: "profile",
        name: state.me.name,
        bio: state.me.bio,
        status: state.me.status,
      })
    ).status,
    200,
  );

  await quota("network", "unidentified", requestPolicies.network);
  for (const address of ["198.51.100.1", "198.51.100.2"]) {
    await limited(
      await api("/api/relay", "", undefined, {
        "x-forwarded-for": address,
        "x-real-ip": address,
        "x-relay-client-ip": address,
      }),
    );
  }
  await limited(await api("/api/auth/sign-in/email", "", {}));
  await reset("network", "unidentified");
  await quota("credentials", "unidentified", requestPolicies.credentials);
  await limited(await api("/api/auth/sign-in/email", "", {}));
  await limited(await api("/api/auth/sign-up/email", "", {}));
  await reset("credentials", "unidentified");
  await quota("loginAccount", "alice@example.com", requestPolicies.loginAccount);
  await limited(
    await api("/api/auth/sign-in/email", "", {
      email: "alice@example.com",
      password: "test-password-123!",
    }),
  );
  await reset("loginAccount", "alice@example.com");
  await reset("reads", user.id);
  const healthy = await api("/api/relay");
  assert.equal(healthy.status, 200, "Normal traffic remains functional after limits recover");
  assert.equal(healthy.headers.get("cache-control"), "private, no-store");
}
