const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../site/kairoz-core.js');
function storage() {
  const map = new Map();
  return { getItem:k => map.get(k) ?? null, setItem:(k,v) => map.set(k,v), removeItem:k => map.delete(k) };
}
const ok = content => ({ok:true, json:async () => ({message:{content}})});
test('memory requires consent and can be deleted', () => {
  const s = storage();
  assert.throws(() => core.remember(s,'fact'));
  core.saveSettings(s,{model:'llama3.2',cloud:false,memory:true});
  core.remember(s,'Prefers Tamil');
  core.remember(s,'Prefers Tamil');
  assert.deepEqual(core.memories(s),['Prefers Tamil']);
  core.clearMemory(s);
  assert.deepEqual(core.memories(s),[]);
});
test('explicit corrections require memory consent and are removable',()=>{
  const s=storage();
  assert.throws(()=>core.saveCorrection(s,'Use short replies'),/Enable memory/);
  core.saveSettings(s,{model:'llama3.2',memory:true});
  core.saveCorrection(s,'Use short replies');
  assert.deepEqual(core.memories(s),['User correction: Use short replies']);
  assert.throws(()=>core.saveCorrection(s,' '.repeat(10)));
  core.removeMemory(s,0);
  assert.deepEqual(core.memories(s),[]);
});
test('local response is preferred', async () => {
  const calls = [];
  const result = await core.ask({question:'Hello',storage:storage(),fetcher:async url => {calls.push(url);return ok('Hi')}});
  assert.equal(result.provider,'local');
  assert.deepEqual(calls,['http://127.0.0.1:11434/api/chat']);
});
test('no cloud request without consent', async () => {
  const calls = [];
  await assert.rejects(core.ask({question:'Private',storage:storage(),fetcher:async url => {calls.push(url);throw Error('offline')}}), /Local AI unavailable/);
  assert.equal(calls.length,1);
});
test('consented fallback includes enabled memory', async () => {
  const s = storage();
  core.saveSettings(s,{model:'llama3.2',cloud:true,memory:true});
  core.remember(s,'Prefers Tamil');
  const result = await core.ask({question:'Hello',storage:s,fetcher:async (url,opts) => {
    if(url.includes('127.0.0.1')) throw Error('offline');
    assert.match(JSON.parse(opts.body).messages[0].content,/Prefers Tamil/);
    return {ok:true,json:async()=>({choices:[{message:{content:'Hello'}}]})};
  }});
  assert.equal(result.provider,'cloud');
});
test('invalid model names rejected', () => {
  assert.throws(()=>core.saveSettings(storage(),{model:'bad model'}));
});
test('Tanglish is used even with older language preferences',async()=>{
  for(const replyLanguage of ['ta','en','auto','tanglish']) {
    const s=storage();core.saveSettings(s,{model:'llama3.2',replyLanguage});
    assert.equal(core.settings(s).replyLanguage,'tanglish');
    await core.ask({question:'Vanakkam',storage:s,fetcher:async(url,options)=>{
      const body=JSON.parse(options.body);
      assert.ok(body.messages[0].content.includes('Always reply in natural Tanglish'));
      return ok('Response');
    }});
  }
});
test('voice selection prefers a known Tamil female voice and respects manual choice',()=>{
  const voices=[{name:'Default',lang:'en-US',voiceURI:'a',default:true},
    {name:'Tamil',lang:'ta-IN',voiceURI:'b'},{name:'Pallavi',lang:'ta-IN',voiceURI:'c'}];
  assert.equal(core.chooseVoice(voices).voiceURI,'c');
  assert.equal(core.chooseVoice(voices,'a').voiceURI,'a');
  assert.equal(core.chooseVoice([]),null);
});
test('reply styles are saved and applied to the assistant prompt',async()=>{
  for(const [replyStyle,phrase] of [['concise','Keep answers concise'],['detailed','Give detailed explanations'],['warm','friendly, considerate']]) {
    const s=storage();core.saveSettings(s,{model:'llama3.2',replyStyle});
    assert.equal(core.settings(s).replyStyle,replyStyle);
    await core.ask({question:'Help me',storage:s,fetcher:async(url,options)=>{
      assert.ok(JSON.parse(options.body).messages[0].content.includes(phrase));
      return ok('Response');
    }});
  }
});
test('local response caching is opt in and cleared with history',async()=>{
  const s=storage();let calls=0;
  core.saveSettings(s,{model:'llama3.2',cache:true});
  const ask=()=>core.ask({question:'Repeat this',storage:s,fetcher:async()=>{calls++;return ok('Answer')}});
  assert.equal((await ask()).cached,undefined);
  assert.equal((await ask()).cached,true);assert.equal(calls,1);
  core.clearHistory(s);await ask();assert.equal(calls,2);
  core.saveSettings(s,{model:'llama3.2',cache:false});await ask();await ask();assert.equal(calls,4);
});
test('history is opt-in, bounded and deletable',()=>{
  const s=storage();
  core.appendHistory(s,'user','Private');
  assert.deepEqual(core.history(s),[]);
  core.saveSettings(s,{model:'llama3.2',history:true});
  core.appendHistory(s,'user','Hello');
  assert.equal(core.history(s)[0].content,'Hello');
  core.clearHistory(s);
  assert.deepEqual(core.history(s),[]);
});
test('individual memories can be removed',()=>{
  const s=storage();
  core.saveSettings(s,{model:'llama3.2',memory:true});
  core.remember(s,'One');core.remember(s,'Two');core.removeMemory(s,0);
  assert.deepEqual(core.memories(s),['Two']);
});
test('memory versions restore snapshots and permanently remove deleted facts',()=>{
  const s=storage();core.saveSettings(s,{model:'llama3.2',memory:true,memoryVersions:true});
  core.remember(s,'First');core.remember(s,'Private');core.remember(s,'Third');
  assert.ok(core.memoryVersions(s).some(v=>v.facts.includes('Private')));
  core.removeMemory(s,1);
  assert.ok(core.memoryVersions(s).every(v=>!v.facts.includes('Private')));
  const version=core.memoryVersions(s).find(v=>v.facts.includes('First'));
  core.restoreMemoryVersion(s,version.id);assert.deepEqual(core.memories(s),['First']);
  core.clearMemory(s);assert.deepEqual(core.memoryVersions(s),[]);
  core.remember(s,'New');core.saveSettings(s,{model:'llama3.2',memory:true,memoryVersions:false});
  assert.deepEqual(core.memoryVersions(s),[]);
});
