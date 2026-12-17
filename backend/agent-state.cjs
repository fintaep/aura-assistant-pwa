const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const queues=new Map(),active=new Set();
const empty=()=>({version:1,memory:{enabled:false,facts:[]},sessions:[]});
const validId=id=>typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id);
function createStore(env){
  const key=env.KAIROZ_WORKSPACE?path.resolve(env.KAIROZ_WORKSPACE):null;
  async function location(create){
    if(!key)throw Error('Workspace is not configured.');
    const root=await fs.realpath(key),dir=path.join(root,'.kairoz');
    if(create)await fs.mkdir(dir).catch(e=>{if(e.code!=='EEXIST')throw e});
    const stat=await fs.lstat(dir);
    if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Unsafe state directory.');
    return path.join(dir,'agent-state.json');
  }
  async function read(){
    try{
      const file=await location(false),stat=await fs.lstat(file);
      if(!stat.isFile()||stat.isSymbolicLink()||stat.size>4000000)throw Error('Invalid agent state file.');
      const state=JSON.parse(await fs.readFile(file,'utf8'));
      if(state.version!==1||!Array.isArray(state.sessions)||state.sessions.length>20||
        typeof state.memory?.enabled!=='boolean'||!Array.isArray(state.memory.facts)||state.memory.facts.length>100)
        throw Error('Invalid agent state.');
      if(state.memory.facts.some(f=>!f||!validId(f.id)||typeof f.text!=='string'||f.text.length>500)||
        state.sessions.some(s=>!s||!validId(s.id)||typeof s.title!=='string'||s.title.length>120||
          !Array.isArray(s.messages)||s.messages.length>20||s.messages.some(m=>!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>6000)))
        throw Error('Invalid agent state entries.');
      return state;
    }catch(e){if(e.code==='ENOENT')return empty();throw e}
  }
  async function update(change){
    const prior=queues.get(key)||Promise.resolve();
    const next=prior.catch(()=>{}).then(async()=>{
      const state=await read(),result=change(state),file=await location(true);
      const serialized=JSON.stringify(state);
      if(Buffer.byteLength(serialized)>4000000)throw Error('Agent storage limit reached.');
      const temp=file+'.'+randomUUID()+'.tmp';
      try{await fs.writeFile(temp,serialized,{flag:'wx',mode:0o600});await fs.rename(temp,file)}
      finally{await fs.unlink(temp).catch(()=>{})}
      return result;
    });
    queues.set(key,next);
    try{return await next}finally{if(queues.get(key)===next)queues.delete(key)}
  }
  function find(state,id){
    if(!validId(id))throw Error('Invalid session ID.');
    const session=state.sessions.find(s=>s.id===id);
    if(!session)throw Error('Session not found.');
    return session;
  }
  return {
    configured:!!key,
    async list(){return (await read()).sessions.map(({messages,...meta})=>({...meta,messageCount:messages.length}))},
    async get(id){return find(await read(),id)},
    create(title){
      if(typeof title!=='string'||!title.trim()||title.length>120)throw Error('Use a session title under 120 characters.');
      return update(state=>{
        if(state.sessions.length>=20)throw Error('Delete a session before creating another (limit 20).');
        const now=new Date().toISOString(),session={id:randomUUID(),title:title.trim(),created:now,updated:now,messages:[]};
        state.sessions.push(session);return session;
      });
    },
    remove(id){return update(state=>{find(state,id);state.sessions=state.sessions.filter(s=>s.id!==id);return {deleted:true}})},
    append(id,question,answer){return update(state=>{
      const session=find(state,id);
      session.messages.push({role:'user',content:question.slice(0,6000)},{role:'assistant',content:answer.slice(0,6000)});
      session.messages=session.messages.slice(-20);session.updated=new Date().toISOString();
      return {sessionId:id};
    })},
    async memory(){return (await read()).memory},
    memoryChange(input){return update(state=>{
      const memory=state.memory;
      if(input.action==='configure'){
        if(typeof input.enabled!=='boolean')throw Error('enabled must be true or false.');
        memory.enabled=input.enabled;if(!memory.enabled)memory.facts=[];
      }else if(input.action==='add'){
        if(!memory.enabled)throw Error('Enable memory before saving a fact.');
        if(typeof input.text!=='string'||!input.text.trim()||input.text.length>500)throw Error('Use a fact under 500 characters.');
        if(memory.facts.length>=100)throw Error('Memory limit reached (100 facts).');
        memory.facts.push({id:randomUUID(),text:input.text.trim()});
      }else if(input.action==='remove'){
        if(!validId(input.id)||!memory.facts.some(f=>f.id===input.id))throw Error('Memory fact not found.');
        memory.facts=memory.facts.filter(f=>f.id!==input.id);
      }else if(input.action==='clear')memory.facts=[];
      else throw Error('Invalid memory action.');
      return memory;
    })},
    async context(id,useMemory=true){
      const state=await read(),messages=id?find(state,id).messages.slice(-6):[];
      const facts=useMemory&&state.memory.enabled?state.memory.facts.slice(-20):[];
      return [...messages.map(m=>m.role+': '+m.content.slice(0,1500)),...facts.map(f=>'Saved user fact: '+f.text)].join('\n');
    },
    claim(id){
      if(!validId(id))throw Error('Invalid session ID.');
      const token=key+'|'+id;
      if(active.has(token))throw Error('This session already has an active request.');
      active.add(token);return ()=>active.delete(token);
    }
  };
}
module.exports={createStore};
