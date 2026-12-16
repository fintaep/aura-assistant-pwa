const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const mcp=require('../backend/mcp.cjs');
const {createServer}=require('../desktop/server.cjs');
const env={...process.env,KAIROZ_MCP_COMMAND:process.execPath,KAIROZ_MCP_ARGS:JSON.stringify([path.join(__dirname,'fixtures','mcp-server.cjs')]),KAIROZ_MCP_TOOLS:'echo'};
test('local MCP lists tools and only calls allowed tools',async()=>{
  const tools=await mcp.list(env);
  assert.deepEqual(tools.map(t=>[t.name,t.allowed]),[['echo',true],['blocked',false]]);
  assert.equal((await mcp.call(env,'echo',{message:'hello'})).content[0].text,'{"message":"hello"}');
  await assert.rejects(mcp.call(env,'blocked',{}),/not allowed/);
  await assert.rejects(mcp.call(env,'echo',[]),/arguments/);
  assert.throws(()=>mcp.config({KAIROZ_MCP_COMMAND:'node'}),/absolute/);
});
test('MCP HTTP calls require same origin and confirmation',async t=>{
  const server=createServer({env});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const post=(body,originHeader=origin)=>fetch(origin+'/api/mcp/call',{method:'POST',headers:{'Content-Type':'application/json',Origin:originHeader},body:JSON.stringify(body)});
  assert.equal((await post({name:'echo',arguments:{}})).status,400);
  assert.equal((await post({name:'echo',arguments:{},confirmed:true},'http://example.com')).status,403);
  const response=await post({name:'echo',arguments:{ok:true},confirmed:true});
  assert.equal(response.status,200);
  assert.equal((await response.json()).result.content[0].text,'{"ok":true}');
});
