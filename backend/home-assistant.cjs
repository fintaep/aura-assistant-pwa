function config(env) {
  if(!env.HOME_ASSISTANT_URL || !env.HOME_ASSISTANT_TOKEN) return null;
  let url;
  try {url=new URL(env.HOME_ASSISTANT_URL);} catch {return null;}
  if(!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname!=='/') return null;
  const entities=[...new Set((env.HOME_ASSISTANT_ENTITIES||'').split(',').map(s=>s.trim())
    .filter(s=>/^(light|switch|fan)\.[a-z0-9_]+$/.test(s)))].slice(0,50);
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
  try {
    const entities=[];
    for(const id of cfg.entities) {
      const state=await request(cfg,'/api/states/'+id,null,fetcher);
      entities.push({id,state:String(state.state||'unknown').slice(0,40),
        name:String(state.attributes?.friendly_name||id).slice(0,100)});
    }
    return {configured:true,entities};
  } catch {throw Error('Home Assistant unavailable.');}
}
async function setState(env,entity,on,fetcher=fetch) {
  const cfg=config(env);
  if(!cfg || !cfg.entities.includes(entity) || typeof on!=='boolean') throw Error('Device is not allowed.');
  const domain=entity.split('.')[0];
  try {await request(cfg,'/api/services/'+domain+'/'+(on?'turn_on':'turn_off'),{entity_id:entity},fetcher);}
  catch {throw Error('Home Assistant action failed.');}
}
module.exports={states,setState};
