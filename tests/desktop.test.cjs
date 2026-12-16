const test = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('../desktop/server.cjs');

test('desktop serves assets and limits local inference to same-origin requests', async t => {
  const calls = [];
  const server = createServer({fetcher:async (url, options) => {
    calls.push({url, body:JSON.parse(options.body)});
    return {ok:true, json:async () => ({message:{content:'Hello'}})};
  }});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await fetch(base + '/')).status,200);
  assert.equal((await fetch(base + '/kairoz-documents.js')).status,200);
  const body = JSON.stringify({model:'llama3.2', messages:[{role:'user',content:'Hi'}]});
  const post = origin => fetch(base + '/api/chat', {method:'POST', headers:{'Content-Type':'application/json', Origin:origin}, body});
  assert.equal((await post('https://example.com')).status,403);
  assert.equal(calls.length,0);
  const response = await post(base);
  assert.equal(response.status,200);
  assert.equal((await response.json()).message.content,'Hello');
  assert.equal(calls[0].url,'http://127.0.0.1:11434/api/chat');
  assert.equal(calls[0].body.stream,false);
  assert.equal((await fetch(base + '/api/chat')).status,404);
});
test('vision accepts local images only through the same-origin endpoint',async t=>{
  let request;
  const server=createServer({fetcher:async (url,opts)=>{
    request={url,body:JSON.parse(opts.body)};
    return {ok:true,json:async()=>({message:{content:'A pixel'}})};
  }});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>server.close(r)));
  const base='http://127.0.0.1:'+server.address().port;
  const body=JSON.stringify({model:'llava',prompt:'Describe',image:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII='});
  const post=origin=>fetch(base+'/api/vision',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body});
  assert.equal((await post('https://example.com')).status,403);
  const response=await post(base);
  assert.equal(response.status,200);
  assert.equal((await response.json()).text,'A pixel');
  assert.equal(request.url,'http://127.0.0.1:11434/api/chat');
  assert.equal(request.body.messages[0].images.length,1);
});
test('automatic model selection chooses an installed model for the request',async t=>{
  const calls=[];
  const server=createServer({fetcher:async(url,options={})=>{
    calls.push({url,options});
    if(url.endsWith('/api/tags'))return {ok:true,json:async()=>({models:[{name:'llama3.2:3b'},{name:'qwen2.5-coder:7b'}]})};
    return {ok:true,json:async()=>({message:{content:'Fixed'}})};
  }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const models=await (await fetch(base+'/api/models')).json();
  assert.deepEqual(models.models,['llama3.2:3b','qwen2.5-coder:7b']);
  const response=await fetch(base+'/api/chat',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
    body:JSON.stringify({model:'auto',messages:[{role:'user',content:'Fix this Python bug'}]})});
  assert.equal(response.status,200);
  assert.equal(JSON.parse(calls.at(-1).options.body).model,'qwen2.5-coder:7b');
  const reasoning=await fetch(base+'/api/chat',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
    body:JSON.stringify({model:'auto',messages:[{role:'user',content:'Prove this equation step by step'}]})});
  assert.equal(reasoning.status,200);
  const routed=JSON.parse(calls.at(-1).options.body);
  assert.equal(routed.model,'llama3.2:3b');
  assert.match(routed.messages[0].content,/work through the problem carefully/);
});
test('Ollama model downloads use a validated same-origin request',async t=>{
  let call;
  const server=createServer({fetcher:async(url,options)=>{
    call={url,options,body:JSON.parse(options.body)};
    return {ok:true,json:async()=>({status:'success'})};
  }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const post=(origin,model)=>fetch(base+'/api/models/pull',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({model})});
  assert.equal((await post('https://example.com','llama3.2')).status,403);
  assert.equal((await post(base,'auto')).status,400);
  const response=await post(base,'llama3.2');
  assert.equal(response.status,200);
  assert.equal(call.url,'http://127.0.0.1:11434/api/pull');
  assert.deepEqual(call.body,{model:'llama3.2',stream:false});
  assert.equal(call.options.signal.aborted,false);
});
test('Ollama runtime reports loaded model VRAM',async t=>{
  const server=createServer({fetcher:async url=>{
    assert.equal(url,'http://127.0.0.1:11434/api/ps');
    return {ok:true,json:async()=>({models:[{name:'llama3.2',size:4096,size_vram:2048}]})};
  }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const data=await (await fetch('http://127.0.0.1:'+server.address().port+'/api/ollama-runtime')).json();
  assert.deepEqual(data.models,[{name:'llama3.2',sizeBytes:4096,vramBytes:2048}]);
});
