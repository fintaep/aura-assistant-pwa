const test=require('node:test');
const assert=require('node:assert/strict');
const home=require('../backend/home-assistant.cjs');
test('home control is limited to configured devices',async()=>{
  const env={HOME_ASSISTANT_URL:'http://home.local:8123',HOME_ASSISTANT_TOKEN:'secret',
    HOME_ASSISTANT_ENTITIES:'light.office,lock.front_door'};
  const calls=[];
  const fetcher=async(url,opts)=>{
    calls.push({url,opts});
    return {ok:true,json:async()=>({state:'on',attributes:{friendly_name:'Office'}})};
  };
  const state=await home.states(env,fetcher);
  assert.deepEqual(state.entities,[{id:'light.office',state:'on',name:'Office'}]);
  assert.ok(!JSON.stringify(state).includes('secret'));
  await assert.rejects(home.setState(env,'lock.front_door',true,fetcher));
  await home.setState(env,'light.office',false,fetcher);
  assert.equal(calls.at(-1).url,'http://home.local:8123/api/services/light/turn_off');
});
