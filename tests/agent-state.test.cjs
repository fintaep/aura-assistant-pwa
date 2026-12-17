const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createStore}=require('../backend/agent-state.cjs');
const {createServer}=require('../backend/server.cjs');
async function setup(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'kairoz-state-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));return {KAIROZ_WORKSPACE:root}}
test('sessions and opt-in facts survive restart, concurrent updates are preserved, disable deletes facts',async t=>{
  const env=await setup(t),store=createStore(env);
  assert.deepEqual(await store.memory(),{enabled:false,facts:[]});
  await assert.rejects(store.memoryChange({action:'add',text:'My name is Mahi'}),/Enable memory/);
  await store.memoryChange({action:'configure',enabled:true});
  await Promise.all(Array.from({length:10},(_,i)=>store.memoryChange({action:'add',text:'Fact '+i})));
  const session=await store.create('Study');await store.append(session.id,'Previous question','Previous answer');
  const restored=createStore(env);assert.equal((await restored.memory()).facts.length,10);
  assert.match(await restored.context(session.id),/Previous answer/);
  assert.match(await restored.context(session.id),/Fact 9/);
  assert.doesNotMatch(await restored.context(session.id,false),/Fact 9/);
  await restored.memoryChange({action:'configure',enabled:false});
  assert.deepEqual(await restored.memory(),{enabled:false,facts:[]});
  const release=store.claim(session.id);assert.throws(()=>restored.claim(session.id),/active request/);release();
  await restored.remove(session.id);await assert.rejects(store.append(session.id,'Late question','Late answer'),/not found/);
  assert.deepEqual(await restored.list(),[]);
});
test('invalid state files are rejected rather than overwritten',async t=>{
  const env=await setup(t),store=createStore(env);await store.create('Original');
  const file=path.join(env.KAIROZ_WORKSPACE,'.kairoz','agent-state.json');
  await fs.writeFile(file,'corrupt');await assert.rejects(store.create('New'));
  assert.equal(await fs.readFile(file,'utf8'),'corrupt');
});
test('agent API includes selected history and consented facts; deletion during generation cannot resurrect a session',async t=>{
  const env=await setup(t),requests=[];let gate,entered;
  const server=createServer({env,fetcher:async(url,options={})=>{
    if(url.endsWith('/api/tags'))return {ok:true,json:async()=>({models:[{name:'llama3.2:3b'}]})};
    requests.push(JSON.parse(options.body));
    if(gate){entered();await gate;gate=null}
    return {ok:true,json:async()=>({message:{content:'Unga study plan ready.'}})};
  }});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
  const base='http://127.0.0.1:'+server.address().port;
  const post=(route,data)=>fetch(base+route,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(data)});
  const session=await(await post('/api/sessions',{title:'Study'})).json();
  await post('/api/memory',{action:'configure',enabled:true});await post('/api/memory',{action:'add',text:'I study physics'});
  assert.equal((await post('/api/agents/run',{question:'Make a plan',sessionId:session.id})).status,200);
  assert.ok(requests.every(r=>r.messages[1].content.includes('I study physics')));
  const detail=await(await fetch(base+'/api/sessions?id='+session.id)).json();assert.equal(detail.messages.length,2);
  const started=new Promise(r=>entered=r);let resume;gate=new Promise(r=>resume=r);
  const running=post('/api/agents/run',{question:'Continue',sessionId:session.id,useMemory:false});await started;
  assert.match(requests.at(-1).messages[1].content,/Unga study plan ready/);
  assert.doesNotMatch(requests.at(-1).messages[1].content,/I study physics/);
  assert.equal((await post('/api/agents/run',{question:'Overlap',sessionId:session.id})).status,409);
  await post('/api/sessions/delete',{id:session.id});resume();
  assert.equal((await running).status,409);
  assert.deepEqual((await(await fetch(base+'/api/sessions')).json()).sessions,[]);
});
