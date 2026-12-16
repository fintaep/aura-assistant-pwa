function config(env) {
  if(!env.HOME_ASSISTANT_URL || !env.HOME_ASSISTANT_TOKEN) return null;
  let url;
  try {url=new URL(env.HOME_ASSISTANT_URL);} catch {return null;}
  if(!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname!=='/') return null;
  const entities=[...new Set((env.HOME_ASSISTANT_ENTITIES||'').split(',').map(s=>s.trim())
    .filter(s=>/^(light|switch|fan|climate|media_player|sensor|binary_sensor)\.[a-z0-9_]+$/.test(s)))].slice(0,50);
  return entities.length?{url:url.origin,token:env.HOME_ASSISTANT_TOKEN,entities}:null;
}
async function request(cfg,route,body,fetcher) {
  const response=await fetcher(cfg.url+route,{method:body?'POST':'GET',
    headers:{Authorization:'Bearer '+cfg.token,'Content-Type':'application/json'},
    ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw Error('Home Assistant request failed.');
  return response.json();
}
async function states(env=process.env,fetcher=fetch) {
  const cfg=config(env);if(!cfg) return {configured:false,entities:[]};
  const entities=[];
  for(let i=0;i<cfg.entities.length;i+=6){
    const group=await Promise.allSettled(cfg.entities.slice(i,i+6).map(async id=>{
      const state=await request(cfg,'/api/states/'+id,null,fetcher);
      const device={id,state:String(state.state??'unknown').slice(0,60),
        name:String(state.attributes?.friendly_name||id).slice(0,100)};
      if(id.startsWith('sensor.'))device.unit=String(state.attributes?.unit_of_measurement||'').slice(0,24);
      if(id.startsWith('climate.')){
        device.current=state.attributes?.current_temperature??null;
        device.target=state.attributes?.temperature??null;
      }
      return device;
    }));
    group.forEach((result,j)=>{
      const id=cfg.entities[i+j];
      entities.push(result.status==='fulfilled'?result.value:{id,name:id,state:'unavailable'});
    });
  }
  return {configured:true,entities};
}
function canSwitch(cfg,id){
  return cfg?.entities.includes(id)&&/^(light|switch|fan|media_player|climate)\./.test(id);
}
async function setState(env,entity,on,fetcher=fetch) {
  const cfg=config(env);
  if(!canSwitch(cfg,entity) || typeof on!=='boolean') throw Error('Device is not allowed.');
  const domain=entity.split('.')[0];
  try {await request(cfg,'/api/services/'+domain+'/'+(on?'turn_on':'turn_off'),{entity_id:entity},fetcher);}
  catch {throw Error('Home Assistant action failed.');}
}
async function runRoutine(env,steps,fetcher=fetch){
  const cfg=config(env);
  if(!Array.isArray(steps)||!steps.length||steps.length>10||
    steps.some(step=>!canSwitch(cfg,step?.entity)||typeof step.on!=='boolean')||
    new Set(steps.map(step=>step.entity)).size!==steps.length)throw Error('Invalid routine.');
  const results=[];
  for(const {entity,on} of steps){
    try{await setState(env,entity,on,fetcher);results.push({entity,ok:true})}
    catch{results.push({entity,ok:false});break}
  }
  return {results};
}
module.exports={states,setState,runRoutine};
