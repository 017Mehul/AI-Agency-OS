import test from 'node:test';
import assert from 'node:assert/strict';

function fixture({reviewerAvailable}) {
  const mission = {id:'fixture-mission',title:'Demo workshop',goal:'Draft a sample agenda',status:'planning_complete'};
  const drafter = {id:'drafter',slug:'proposal-writer',name:'Fixture drafter'};
  const qa = {id:'reviewer',slug:'qa-inspector',name:'Fixture reviewer'};
  const tasks = [
    {id:'draft',agent_id:drafter.id,title:'Draft practice agenda',description:'Prepare a fictional outline',status:'ready',input:{requires_approval:true,qa_required:false},dependencies:[],attempt_count:0,max_attempts:1},
    {id:'review',agent_id:drafter.id,title:'Summarize',description:'Summarize the fixture outline',status:'pending',input:{},dependencies:['draft']}
  ];
  const approvals=[];
  const runs=[];
  const events=[];
  const modelCalls=[];
  const db={missions:[mission],mission_tasks:tasks,agents:reviewerAvailable?[drafter,qa]:[drafter],agent_runs:runs,agent_events:events,approvals};
  const json=value=>Response.json(value);
  async function offlineFetch(raw, init = {}) {
    const url=new URL(raw);
    const body=init.body?JSON.parse(init.body):null;
    if (url.origin==='https://model.fixture.invalid') {
      assert.equal(url.pathname,'/v1/chat/completions');
      const isReview=body.messages[0].content.includes('Validate another agent');
      modelCalls.push(isReview?'qa':'draft');
      return json({choices:[{message:{content:JSON.stringify(isReview?{pass:true,issues:[],corrections:[],confidence:88}:{subject:'Fixture only',message:'Draft agenda'})}}]});
    }
    assert.equal(url.origin,'https://db.fixture.invalid','the replay never uses a live provider');
    const table=url.pathname.split('/').at(-1);
    assert.ok(db[table], 'known fixture table: '+table);
    const method=init.method||'GET';
    if (method==='POST') {
      const row={id:table+'-'+(db[table].length+1),...body};
      db[table].push(row);
      return json([row]);
    }
    const records=db[table].filter(row=>{
      if (url.searchParams.has('id') && url.searchParams.get('id')!=='eq.'+row.id) return false;
      if (url.searchParams.has('slug') && url.searchParams.get('slug')!=='eq.'+row.slug) return false;
      const status=url.searchParams.get('status');
      if (status?.startsWith('eq.') && status!=='eq.'+row.status && table!=='agents') return false;
      if (status?.startsWith('neq.') && status==='neq.'+row.status) return false;
      if (table==='approvals' && url.searchParams.has('task_id') && url.searchParams.get('task_id')!=='eq.'+row.task_id) return false;
      return true;
    });
    if (method==='PATCH') records.forEach(row=>Object.assign(row,body));
    return json(records.slice(0,Number(url.searchParams.get('limit'))||records.length));
  }
  return {mission,tasks,approvals,events,runs,modelCalls,offlineFetch};
}

test('synthetic replay first waits for a human, then honors mandatory QA', async t=>{
  const env = {
    SUPABASE_URL:'https://db.fixture.invalid',
    SUPABASE_PUBLISHABLE_KEY:'fixture-db-public',
    SUPABASE_SERVICE_TOKEN:'fixture-db-service',
    AI_PROVIDER:'openai',
    AI_ENABLE_DRAFT_PROVIDER:'1',
    AI_BASE_URL:'https://model.fixture.invalid/v1',
    OPENAI_API_KEY:'fixture-model-key'
  };
  const prior=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
  Object.assign(process.env,env);
  t.after(()=>{for(const [key,value] of Object.entries(prior)) {if(value===undefined)delete process.env[key];else process.env[key]=value;}});
  const {runNextTask}=await import('../lib/mission-engine.js');

  for (const reviewerAvailable of [false,true]) {
    await t.test(reviewerAvailable?'approved synthetic draft passes review':'missing review blocks the downstream task',async step=>{
      const state=fixture({reviewerAvailable});
      step.mock.method(globalThis,'fetch',state.offlineFetch);
      const first=await runNextTask(state.mission);
      assert.equal(first.status,'waiting_approval');
      assert.equal(state.approvals.length,1);
      assert.deepEqual(state.modelCalls,[]);
      // Stand-in for a user's deliberate decision in the approvals UI.
      state.approvals[0].status='approved';
      state.mission.status='running';

      const result=await runNextTask(state.mission);
      if (reviewerAvailable) {
        assert.equal(result.status,'completed');
        assert.equal(state.tasks[0].qa_status,'passed');
        assert.equal(state.tasks[1].status,'ready');
        assert.deepEqual(state.modelCalls,['draft','qa']);
      } else {
        assert.equal(result.status,'failed');
        assert.equal(state.tasks[0].qa_status,'failed');
        assert.equal(state.tasks[1].status,'pending');
        assert.equal(state.mission.status,'failed');
        assert.deepEqual(state.modelCalls,['draft']);
        assert.equal(state.events.some(event=>event.event_type==='task_completed'),false);
      }
    });
  }
});
