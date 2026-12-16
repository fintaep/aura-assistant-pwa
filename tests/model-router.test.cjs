const test=require('node:test');
const assert=require('node:assert/strict');
const router=require('../backend/model-router.cjs');
test('model selection routes coding, reasoning, vision and general requests',()=>{
  const models=['llama3.2:3b','qwen2.5-coder:7b','deepseek-r1:8b','llava:7b'];
  assert.equal(router.choose(models,[{role:'user',content:'Fix this JavaScript bug'}]).model,'qwen2.5-coder:7b');
  assert.equal(router.choose(models,[{role:'user',content:'Prove this equation step by step'}]).model,'deepseek-r1:8b');
  assert.equal(router.choose(models,[{role:'user',content:'Describe this',images:['image']}]).model,'llava:7b');
  assert.equal(router.choose(models,[{role:'user',content:'Say hello'}]).model,'llama3.2:3b');
});
test('model selection falls back to installed models and rejects an empty inventory',()=>{
  assert.deepEqual(router.choose(['custom-local:latest'],[{role:'user',content:'Write code'}]),{model:'custom-local:latest',task:'code',matched:false});
  assert.throws(()=>router.choose([],[{role:'user',content:'Hi'}]),/No local Ollama models/);
});
