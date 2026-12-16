const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const skills=require('../backend/skills.cjs');
const {createServer}=require('../desktop/server.cjs');

async function workspace(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'kairoz-skills-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  return {KAIROZ_WORKSPACE:root};
}
test('skills round-trip Markdown, preserve existing files and enforce bounded paths',async t=>{
  const env=await workspace(t);
  assert.deepEqual(await skills.list(env),[]);
  const content='---\nname: study-helper\ndescription: Make a study plan\n---\n# Instructions\nUse short steps.';
  await skills.create(env,'study-helper',content);
  assert.deepEqual(await skills.list(env),[{id:'study-helper'}]);
  assert.equal((await skills.read(env,'study-helper')).content,content);
  await assert.rejects(skills.create(env,'study-helper','Replacement'));
  assert.equal((await skills.read(env,'study-helper')).content,content);
  for(const id of ['../outside','C:\\outside','UPPER','a/b','']){
    await assert.rejects(skills.read(env,id));await assert.rejects(skills.create(env,id,'Content'));
  }
  for(const content of ['', '\0', 'x'.repeat(16001),'அ'.repeat(6000)])await assert.rejects(skills.create(env,'large',content));
});
test('skills cannot be loaded through a linked folder outside the workspace',async t=>{
  const env=await workspace(t),outside=await workspace(t);
  await skills.create(env,'valid','Instructions');
  await fs.writeFile(path.join(outside.KAIROZ_WORKSPACE,'SKILL.md'),'Outside instructions');
  await fs.symlink(outside.KAIROZ_WORKSPACE,path.join(env.KAIROZ_WORKSPACE,'.kairoz','skills','linked'),process.platform==='win32'?'junction':'dir');
  assert.deepEqual(await skills.list(env),[{id:'valid'}]);
  await assert.rejects(skills.read(env,'linked'),/Unsafe/);
});
test('same-origin skill import and selected workflow reach every local agent without cloud calls',async t=>{
  const env=await workspace(t),calls=[];
  const server=createServer({env,fetcher:async(url,options={})=>{
    assert.ok(url.startsWith('http://127.0.0.1:11434/'));
    if(url.endsWith('/api/tags'))return {ok:true,json:async()=>({models:[{name:'llama3.2:3b'}]})};
    calls.push(JSON.parse(options.body));return {ok:true,json:async()=>({message:{content:'Oru short study plan.'}})};
  }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const post=(route,body,origin=base)=>fetch(base+route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const body={id:'study-helper',content:'Create a short study plan with breaks.'};
  assert.equal((await post('/api/skills',body,'https://example.com')).status,403);
  assert.equal((await post('/api/skills',body)).status,201);
  assert.equal((await post('/api/skills',body)).status,400);
  const detail=await (await fetch(base+'/api/skills?id=study-helper')).json();
  assert.equal(detail.content,body.content);
  const response=await post('/api/agents/run',{question:'Plan revision for tomorrow.',skill:'study-helper'});
  assert.equal(response.status,200);
  assert.equal((await response.json()).answer,'Oru short study plan.');
  assert.equal(calls.length,4);
  assert.ok(calls.every(call=>call.messages[1].content.includes(body.content)));
  assert.ok(calls.every(call=>call.messages[0].content.includes('natural Tanglish')));
  assert.equal((await post('/api/agents/run',{question:'Hello',skill:'../escape'})).status,502);
  assert.equal(calls.length,4);
});
