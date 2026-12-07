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

const row = {id:"approval-fixture", mission_id:"mission-fixture", task_id:"task-fixture", action:"save_draft", status:"pending"};
const authHeaders = { owner: {authorization:"Bearer synthetic-owner"}, visitor: {authorization:"Bearer synthetic-visitor"} };
const json = value => Response.json(value);
const approvalReq = headers => ({method:"POST",headers,body:{id:row.id,action:"approve"}});
function workflowMock(t) {
  const effectCounts = {approvals:0,notifications:0,mission_tasks:0,missions:0,agent_events:0};
  let status = "pending";
  t.mock.method(globalThis,"fetch",async (resource, request) => {
    const url = new URL(resource);
    const owner = request.headers.Authorization === "Bearer synthetic-owner";
    if (url.pathname === "/auth/v1/user") return json({id:owner?"owner":"visitor"});
    const table=url.pathname.split("/").at(-1);
    if (request.method === "GET") {
      if (table === "approvals") return json(owner?[{...row,status}]:[]);
      if (table === "missions") return json([{id:"mission-fixture",created_by:"owner"}]);
      throw new Error("Unexpected fixture read");
    }
    if (table === "approvals") {
      assert.equal(request.method,"PATCH");
      assert.equal(owner,true,"Approval transition must use human actor token");
      assert.equal(url.searchParams.get("status"),"eq.pending","Only a pending approval can transition");
      if (status !== "pending") return json([]);
      status = JSON.parse(request.body).status;
    }
    assert.ok(Object.hasOwn(effectCounts,table),"Unexpected fixture effect");
    effectCounts[table]++;
    return json([{...row,status}]);
  });
  return effectCounts;
}

test("a different signed-in user cannot resolve another owner's approval", async t => {
  const counts = workflowMock(t);
  const res = response();
  await approvals(approvalReq(authHeaders.visitor),res);
  assert.equal(res.statusCode,404);
  assert.deepEqual(Object.values(counts),[0,0,0,0,0]);
});

test("concurrent approvals and retry yield one state transition and one effect set", async t => {
  const counts = workflowMock(t);
  const first = response(), second=response(), retry=response();
  await Promise.all([approvals(approvalReq(authHeaders.owner),first),approvals(approvalReq(authHeaders.owner),second)]);
  await approvals(approvalReq(authHeaders.owner),retry);
  assert.deepEqual([first.statusCode,second.statusCode].sort(),[200,409]);
  assert.equal(retry.statusCode,409);
  assert.deepEqual(Object.values(counts),[1,1,1,1,1]);
});
