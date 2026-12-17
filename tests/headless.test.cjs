const test=require('node:test');
const assert=require('node:assert/strict');
const {createServer}=require('../backend/server.cjs');
test('headless agent accepts the configured UI, rejects other origins and serves no UI assets',async t=>{
  const origin='http://localhost:5173',calls=[];
  const server=createServer({env:{KAIROZ_UI_ORIGIN:origin},fetcher:async(url,options={})=>{
    if(url.endsWith('/api/tags'))return {ok:true,json:async()=>({models:[{name:'llama3.2:3b'}]})};
    calls.push(JSON.parse(options.body));return {ok:true,json:async()=>({message:{content:'Unga task-ku badhil ready.'}})};
  }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const health=await fetch(base+'/api/health',{headers:{Origin:origin}});
  assert.equal(health.headers.get('access-control-allow-origin'),origin);
  assert.equal((await health.json()).mode,'headless');
  for(const route of ['/','/index.html','/kairoz-workspace.js'])assert.equal((await fetch(base+route)).status,404);
  const preflight=await fetch(base+'/api/agents/run',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
  assert.equal(preflight.status,204);
  const post=ui=>fetch(base+'/api/agents/run',{method:'POST',headers:{Origin:ui,'Content-Type':'application/json'},body:JSON.stringify({question:'Explain this task.'})});
  assert.equal((await post('http://localhost:9999')).status,403);
  assert.equal((await post('https://example.com')).status,403);
  assert.equal(calls.length,0);
  const response=await post(origin);assert.equal(response.status,200);
  assert.equal((await response.json()).answer,'Unga task-ku badhil ready.');
  assert.equal(calls.length,4);
  assert.equal((await fetch(base+'/api/agents/run',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'DELETE'}})).status,403);
});
test('headless configuration cannot allow wildcard, remote or path-based UI origins',()=>{
  for(const origin of ['*','https://example.com','http://localhost:5173/','http://localhost:5173/path'])
    assert.throws(()=>createServer({env:{KAIROZ_UI_ORIGIN:origin}}));
});
