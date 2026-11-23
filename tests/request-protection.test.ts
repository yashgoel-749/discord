import test from "node:test";
import assert from "node:assert/strict";
import { RequestAdmission, trustedClientAddress } from "../src/lib/request-admission";
import { checkBodyHeaders, maxRequestBodyBytes, readJsonBody } from "../src/lib/request-body";
import { HttpError } from "../src/lib/http-error";

test("IP quotas use only platform-provided or explicitly trusted proxy addresses", () => {
  const headers = new Headers({
    "x-vercel-forwarded-for": "203.0.113.8",
    "x-forwarded-for": "198.51.100.1",
    "x-real-ip": "198.51.100.2",
    "x-relay-client-ip": "198.51.100.3",
  });
  assert.equal(
    trustedClientAddress(headers, { vercel: true, trustReverseProxy: false }),
    "203.0.113.8",
  );
  assert.equal(
    trustedClientAddress(headers, { vercel: false, trustReverseProxy: false }),
    "unidentified",
  );
  assert.equal(
    trustedClientAddress(headers, { vercel: false, trustReverseProxy: true }),
    "198.51.100.1",
  );
  headers.set("x-vercel-forwarded-for", "not-an-ip");
  assert.equal(
    trustedClientAddress(headers, { vercel: true, trustReverseProxy: true }),
    "unidentified",
  );
});

test("request bursts are limited and refill without blocking another visitor", () => {
  const gate = new RequestAdmission();
  for (let i = 0; i < 120; i++) {
    const admitted = gate.enter("a", 0);
    assert.equal(admitted.kind, "allowed");
    if (admitted.kind === "allowed") admitted.release();
  }
  assert.equal(gate.enter("a", 0).kind, "limited");
  assert.equal(gate.enter("b", 0).kind, "allowed");
  assert.equal(gate.enter("a", 50).kind, "allowed");
});

test("in-flight work is bounded per visitor and per instance; releases are idempotent", () => {
  const gate = new RequestAdmission();
  const admitted = [];
  for (let i = 0; i < 32; i++) {
    const slot = gate.enter(String(Math.floor(i / 8)), 0);
    assert.equal(slot.kind, "allowed");
    if (slot.kind === "allowed") admitted.push(slot);
    if (i === 7) assert.equal(gate.enter("0", 0).kind, "limited");
  }
  assert.equal(gate.enter("other", 0).kind, "busy");
  admitted[0].release();
  admitted[0].release();
  assert.equal(gate.enter("other", 0).kind, "allowed");
  assert.equal(gate.enter("other", 0).kind, "busy");
});

test("random visitor keys cannot grow limiter memory without a bound", () => {
  const gate = new RequestAdmission();
  for (let i = 0; i < 4096; i++) {
    const slot = gate.enter(String(i), 0);
    assert.equal(slot.kind, "allowed");
    if (slot.kind === "allowed") slot.release();
  }
  assert.equal(gate.enter("new", 0).kind, "busy");
  assert.equal(gate.enter("new", 60001).kind, "allowed");
});

const post = (body: string) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
const hasStatus = (status: number) => (error: unknown) =>
  error instanceof HttpError && error.status === status;

test("body validation rejects oversized headers, malformed lengths, and incorrect media types", () => {
  const oversized = post("{}");
  oversized.headers.set("Content-Length", String(maxRequestBodyBytes + 1));
  assert.throws(() => checkBodyHeaders(oversized), hasStatus(413));
  oversized.headers.set("Content-Length", "-1");
  assert.throws(() => checkBodyHeaders(oversized), hasStatus(400));
  const wrongType = post("{}");
  wrongType.headers.set("Content-Type", "text/plain");
  assert.throws(() => checkBodyHeaders(wrongType), hasStatus(415));
});

test("JSON bodies are validated and actual streamed bytes override a dishonest Content-Length", async () => {
  assert.deepEqual(await readJsonBody(post('{"hello":"world"}')), { hello: "world" });
  await assert.rejects(readJsonBody(post("{")), hasStatus(400));
  const huge = post(JSON.stringify("x".repeat(maxRequestBodyBytes)));
  huge.headers.set("Content-Length", "2");
  await assert.rejects(readJsonBody(huge), hasStatus(413));
});

test("stalled request bodies time out and release their stream reader", async () => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      cancelled = true;
    },
  });
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stream,
    duplex: "half",
  };
  const request = new Request("http://localhost/api", init);
  await assert.rejects(readJsonBody(request), hasStatus(408));
  assert.equal(cancelled, true);
  assert.equal(stream.locked, false);
});

test("disconnected callers release the body reader rather than holding a request slot", async () => {
  const controller = new AbortController();
  const stream = new ReadableStream<Uint8Array>();
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stream,
    duplex: "half",
    signal: controller.signal,
  };
  const request = new Request("http://localhost/api", init);
  const reading = readJsonBody(request);
  controller.abort();
  await assert.rejects(reading, hasStatus(408));
  assert.equal(stream.locked, false);
});
