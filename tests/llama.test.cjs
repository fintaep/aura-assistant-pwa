const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {createLlama}=require('../backend/llama.cjs');

function setup(t,dependencies={},persist=false){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'kairoz-model-'));
  for(const name of ['first.gguf','second.gguf','ignore.txt'])fs.writeFileSync(path.join(directory,name),'fixture');
  fs.mkdirSync(path.join(directory,'directory.gguf'));
  const children=[];
  const env={KAIROZ_LLAMA_SERVER:process.execPath,KAIROZ_GGUF:path.join(directory,'first.gguf'),
    ...(persist?{KAIROZ_LLAMA_STATE:path.join(directory,'selection.json')}:{})};
  const runtime=createLlama(env,{
    allocatePort:async()=>12345,poll:async()=>{},
    spawnProcess:(executable,args)=>{
      const child=new EventEmitter();child.args=args;child.killed=false;
      child.kill=()=>{child.killed=true;child.emit('exit',0)};children.push(child);return child;
    },
    request:async url=>({ok:true,json:async()=>url.endsWith('/v1/models')?
      {data:[{id:'kairoz-local'}]}:{choices:[{message:{content:'Vanakkam! Eppadi help pannattum?'}}]}}),
    ...dependencies
  });
  t.after(()=>{runtime.close();fs.rmSync(directory,{recursive:true,force:true})});
  return {runtime,children,directory,env};
}

test('switching unloads the model, supports return, and rejects unknown paths',async t=>{
  const {runtime,children}=setup(t);
  assert.deepEqual(runtime.info().models,['first.gguf','second.gguf']);
  for(const name of ['../outside.gguf','ignore.txt','missing.gguf','directory.gguf'])
    assert.throws(()=>runtime.select(name),/available GGUF/);
  await runtime.chat([{role:'user',content:'Hi'}]);
  assert.equal(runtime.info().loaded,true);
  runtime.select('second.gguf');
  assert.equal(children[0].killed,true);
  assert.equal(runtime.info().loaded,false);
  assert.equal(runtime.info().previous,'first.gguf');
  await runtime.chat([{role:'user',content:'Hi again'}]);
  assert.ok(children[1].args.some(arg=>arg.endsWith('second.gguf')));
  runtime.select(runtime.info().previous);
  assert.equal(runtime.info().model,'first.gguf');
  assert.equal(runtime.info().previous,'second.gguf');
  runtime.close();
  assert.throws(()=>runtime.select('second.gguf'),/closed/);
});

test('Stop cancels during cold loading without starting a completion or switching a loading model',async t=>{
  let release,started,completions=0;
  const waiting=new Promise(resolve=>{started=resolve});
  const gate=new Promise(resolve=>{release=resolve});
  const {runtime}=setup(t,{request:async url=>{
    if(url.endsWith('/v1/models')){started();await gate;return {ok:true,json:async()=>({data:[{id:'kairoz-local'}]})}}
    completions++;return {ok:true,json:async()=>({choices:[{message:{content:'Ready'}}]})};
  }});
  const controller=new AbortController();
  const response=runtime.chat([{role:'user',content:'Hi'}],controller.signal);
  await waiting;
  assert.throws(()=>runtime.select('second.gguf'),/active request/);
  controller.abort();
  await assert.rejects(response,{name:'AbortError'});
  assert.equal(runtime.info().active,0);
  assert.equal(completions,0);
  assert.throws(()=>runtime.select('second.gguf'),/active request/);
  release();
  assert.equal(await runtime.chat([{role:'user',content:'New request'}]),'Ready');
  assert.equal(completions,1);
  runtime.select('second.gguf');
});

test('a disappearing model folder does not crash status or allow a switch',t=>{
  const {runtime,directory}=setup(t);
  fs.rmSync(directory,{recursive:true,force:true});
  assert.deepEqual(runtime.info().models,[]);
  assert.throws(()=>runtime.select('second.gguf'),/available GGUF/);
});

test('model choice and return survive restart, while stale or unsafe preferences fall back',t=>{
  const {runtime,env,directory}=setup(t,{},true);
  runtime.select('second.gguf');runtime.close();
  const restored=createLlama(env);t.after(()=>restored.close());
  assert.equal(restored.info().model,'second.gguf');
  assert.equal(restored.info().previous,'first.gguf');
  assert.equal(restored.info().persistent,true);
  restored.select(restored.info().previous);restored.close();
  const returned=createLlama(env);t.after(()=>returned.close());
  assert.equal(returned.info().model,'first.gguf');
  assert.equal(returned.info().previous,'second.gguf');
  for(const data of ['invalid json',JSON.stringify({model:'../escape.gguf',previous:'second.gguf'}),JSON.stringify({model:'missing.gguf'}),'x'.repeat(3000)]){
    fs.writeFileSync(env.KAIROZ_LLAMA_STATE,data);
    const fallback=createLlama(env);assert.equal(fallback.info().model,'first.gguf');
    assert.equal(fallback.info().previous,null);fallback.close();
  }
  assert.deepEqual(fs.readdirSync(directory).filter(name=>name.endsWith('.tmp')),[]);
});

test('a failed preference write preserves the loaded model and its process',async t=>{
  const {runtime,children,env}=setup(t,{},true);
  await runtime.chat([{role:'user',content:'Hi'}]);
  fs.mkdirSync(env.KAIROZ_LLAMA_STATE);
  assert.throws(()=>runtime.select('second.gguf'),/current model is unchanged/);
  assert.equal(runtime.info().model,'first.gguf');
  assert.equal(runtime.info().loaded,true);
  assert.equal(children[0].killed,false);
});
