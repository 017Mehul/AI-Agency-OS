import test from "node:test";
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://supabase.example.test";
process.env.SUPABASE_PUBLISHABLE_KEY = "synthetic-public-key";
process.env.ACTIVEPIECES_M2M_SECRET = "synthetic-automation-token";

const {default: approvals} = await import("../api/approvals.js");

function response() {
  return {
    statusCode: 200,
    headers: new Map(),
    body: null,
    setHeader(key, value) { this.headers.set(key, value); },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

test("returns a method contract before doing any authentication or database I/O", async t => {
  const request = t.mock.method(globalThis, "fetch", () => {
    throw new Error("Unexpected network I/O");
  });
  const res = response();
  await approvals({method: "OPTIONS", headers: {}, url: "/"}, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.get("Allow"), "GET, POST");
  assert.equal(request.mock.callCount(), 0);
});

test("rejects a background write before querying approvals", async t => {
  const request = t.mock.method(globalThis, "fetch", () => {
    throw new Error("Unexpected network I/O");
  });
  const res = response();
  await approvals({method:"POST", headers:{authorization:"Bearer synthetic-automation-token"},body:{}}, res);
  assert.equal(res.statusCode, 403);
  assert.equal(request.mock.callCount(), 0);
});

test("missing or expired human login is a 401 rather than not-found", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => new Response("{}", {status:401}));
  const absent = response();
  await approvals({method:"POST", headers:{},body:{}}, absent);
  assert.equal(absent.statusCode, 401);
  assert.equal(request.mock.callCount(), 0);
  const expired = response();
  await approvals({method:"POST", headers:{authorization:"Bearer expired-fixture"},body:{}}, expired);
  assert.equal(expired.statusCode, 401);
  assert.equal(request.mock.callCount(), 1);
});

test("backend failure is reported as retryable without leaking an upstream response", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("{}", {status:503}));
  const res = response();
  await approvals({method:"POST", headers:{authorization:"Bearer human-fixture"},body:{}}, res);
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.error, "The approval service is temporarily unavailable");
});
