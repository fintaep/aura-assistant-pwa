const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const missions=require('./missions.cjs');
async function read(env) {
  if(!env.KAIROZ_WORKSPACE) return [];
  const root=await fs.realpath(env.KAIROZ_WORKSPACE),dir=path.join(root,'.kairoz');
  const info=await fs.lstat(dir).catch(()=>null);
  if(!info) return [];
  if(!info.isDirectory() || info.isSymbolicLink()) throw Error('Unsafe workspace state.');
  const file=path.join(dir,'schedules.json'),stat=await fs.lstat(file).catch(()=>null);
  if(!stat) return [];
  if(!stat.isFile() || stat.isSymbolicLink() || stat.size>100000) throw Error('Unsafe schedule file.');
  const data=JSON.parse(await fs.readFile(file,'utf8'));
  return Array.isArray(data)?data.slice(0,20):[];
}
async function save(env,items) {
  const {state}=await missions.workspace(env);
  await missions.writeState(state,'schedules.json',JSON.stringify(items,null,2));
}
let pending=Promise.resolve();
function mutate(env,change) {
  const task=pending.then(async()=>{
    const items=await read(env),result=change(items);
    await save(env,items);return result;
  });
  pending=task.catch(()=>{});
  return task;
}
async function add(env,query,minutes) {
  if(typeof query!=='string'||!query.trim()||query.length>200||![60,1440].includes(minutes)) throw Error('Invalid schedule.');
  return mutate(env,items=>{
    if(items.length>=20) throw Error('Schedule limit reached.');
    const item={id:randomUUID(),query:query.trim(),minutes,next:Date.now()+minutes*60000};
    items.push(item);return item;
  });
}
async function remove(env,id) {
  return mutate(env,items=>{const index=items.findIndex(s=>s.id===id);if(index>=0)items.splice(index,1);});
}
function start(env) {
  let busy=false;
  const tick=async()=>{
    if(busy || !env.KAIROZ_WORKSPACE) return;
    busy=true;
    try {
      const items=await read(env);
      for(const item of items) {
        if(![60,1440].includes(item.minutes)||!Number.isFinite(item.next)||item.next>Date.now()||
          typeof item.query!=='string'||item.query.length>200) continue;
        // Persist the next run before executing to avoid duplicate runs after a crash.
        const claimed=await mutate(env,current=>{
          const entry=current.find(s=>s.id===item.id);
          if(!entry || entry.next>Date.now()) return false;
          entry.next=Date.now()+entry.minutes*60000;return true;
        });
        if(!claimed) continue;
        let result;
        try {const run=await missions.execute({query:item.query},env);result={lastRun:run.id,lastStatus:run.status};}
        catch {result={lastStatus:'failed'};}
        await mutate(env,current=>{const entry=current.find(s=>s.id===item.id);if(entry)Object.assign(entry,result);});
      }
    } catch {} finally {busy=false;}
  };
  const timer=setInterval(tick,60000);timer.unref();
  tick();
  return ()=>clearInterval(timer);
}
module.exports={read,add,remove,start};
