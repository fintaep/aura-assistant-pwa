const test=require('node:test');
const assert=require('node:assert/strict');
const providers=require('../backend/providers.cjs');
test('configured providers expose models without keys',()=>{
  assert.deepEqual(providers.configured({OPENAI_API_KEY:'secret',OPENAI_MODEL:'test-model'}),[{id:'openai',model:'test-model'}]);
});
test('all adapters send credentials only to fixed provider endpoints',async()=>{
  const entries=[['openai','OPENAI'],['gemini','GEMINI'],['claude','ANTHROPIC'],['deepseek','DEEPSEEK'],['grok','XAI']];
  for(const [id,prefix] of entries){
    const env={[prefix+'_API_KEY']:'secret',[prefix+'_MODEL']:'test-model'};
    const answer=await providers.complete(id,[{role:'system',content:'System'},{role:'user',content:'Hello'}],{
      env,fetcher:async(url,options)=>{
        assert.ok(url.startsWith('https://'));
        const body=JSON.parse(options.body);
        if(id==='claude'){
          assert.equal(options.headers['x-api-key'],'secret');
          assert.equal(body.system,'System');
          assert.equal(body.messages.length,1);
          return {ok:true,json:async()=>({content:[{type:'text',text:'Hello'}]})};
        }
        assert.equal(options.headers.Authorization,'Bearer secret');
        return {ok:true,json:async()=>({choices:[{message:{content:'Hello'}}]})};
      }
    });
    assert.equal(answer,'Hello');
  }
});
test('provider errors do not leak secrets',async()=>{
  await assert.rejects(providers.complete('openai',[{role:'user',content:'Hi'}],{
    env:{OPENAI_API_KEY:'secret',OPENAI_MODEL:'model'},fetcher:async()=>{throw Error('secret')}
  }),error=>error.message==='Provider request failed');
  await assert.rejects(providers.complete('unknown',[]),/Unknown provider/);
});
