const test=require('node:test');
const assert=require('node:assert/strict');
const {execute}=require('../backend/agents.cjs');
test('local agent team plans, solves, reviews and supervises a request',async()=>{
  const calls=[];
  const fetcher=async(url,options={})=>{
    if(url.endsWith('/api/tags'))return {ok:true,json:async()=>({models:[{name:'llama3.2:3b'}]})};
    const body=JSON.parse(options.body);calls.push(body);
    return {ok:true,json:async()=>({message:{content:['Step 1','Draft answer','No errors found','Final answer'][calls.length-1]}})};
  };
  const result=await execute({question:'Explain the task safely',fetcher});
  assert.equal(result.model,'llama3.2:3b');
  assert.deepEqual(result.agents,['planner','solver','reviewer','supervisor']);
  assert.equal(calls.length,4);
  assert.match(calls[1].messages[1].content,/Step 1/);
  assert.match(calls[3].messages[1].content,/No errors found/);
  assert.equal(calls.every(call=>call.stream===false),true);
  assert.ok(calls.every(call=>call.messages[0].content.includes('natural Tanglish')));
});
test('agent team validates tasks and requires a local model',async()=>{
  await assert.rejects(execute({question:' '}),/under 2,400 characters/);
  await assert.rejects(execute({question:'Valid task',fetcher:async()=>({ok:true,json:async()=>({models:[]})})}),/No local Ollama models/);
});
