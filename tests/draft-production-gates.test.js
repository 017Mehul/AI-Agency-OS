import test from "node:test";
import assert from "node:assert/strict";
import { draftProviderEnabled, requireDraftProvider } from "../lib/draft-mode.js";
import { aiJSON } from "../lib/ai.js";
import runMission from "../api/mission-run.js";

test("draft provider gate defaults off irrespective of credentials",()=>{
  for(const env of [{},{OPENAI_API_KEY:"fixture-key"},{AI_ENABLE_DRAFT_PROVIDER:"true"}]) {
    assert.equal(draftProviderEnabled(env),false);
    assert.throws(()=>requireDraftProvider(env),{code:"DRAFT_PROVIDER_DISABLED"});
  }
  assert.doesNotThrow(()=>requireDraftProvider({AI_ENABLE_DRAFT_PROVIDER:"1"}));
});

test("planner cannot contact the live provider while draft execution is disabled",async t=>{
  const prior=process.env.AI_ENABLE_DRAFT_PROVIDER;
  delete process.env.AI_ENABLE_DRAFT_PROVIDER;
  t.after(()=>{if(prior!==undefined)process.env.AI_ENABLE_DRAFT_PROVIDER=prior;});
  const call=t.mock.method(globalThis,"fetch",async()=>{throw new Error("network forbidden");});
  await assert.rejects(()=>aiJSON([]),{code:"DRAFT_PROVIDER_DISABLED"});
  assert.equal(call.mock.callCount(),0);
});

function response() {
 const state={code:200,headers:{},body:null};
 return {state,setHeader(name,value){state.headers[name]=value;},status(code){state.code=code;return this;},json(body){state.body=body;return this;}};
}
test("owner step endpoint rejects non-POST and unattended credentials",async t=>{
  const fetch=t.mock.method(globalThis,"fetch",async()=>{throw new Error("network forbidden");});
  const get=response();
  await runMission({method:"GET",headers:{}},get);
  assert.equal(get.state.code,405);
  assert.equal(get.state.headers.Allow,"POST");
  const unattended=response();
  await runMission({method:"POST",headers:{"x-ai-agency-internal-secret":"fixture"}},unattended);
  assert.equal(unattended.state.code,401);
  assert.equal(fetch.mock.callCount(),0);
});
