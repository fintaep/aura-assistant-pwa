const {spawn}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const path=require('node:path');
const fs=require('node:fs');
const net=require('node:net');

function repeated(text){
  const words=text.replace(/```[\s\S]*?```/g,'').toLowerCase().split(/\s+/);
  for(let width=3;width<=24;width++){
    for(let i=0;i+4*width<=words.length;i++){
      if(words[i]!==words[i+width])continue;
      let j=width;
      while(j<4*width&&words[i+j]===words[i+j-width])j++;
      if(j===4*width)return true;
    }
  }
  return false;
}

async function freePort(){
  const socket=net.createServer();
  return new Promise((resolve,reject)=>{
    socket.once('error',reject);
    socket.listen(0,'127.0.0.1',()=>{
      const {port}=socket.address();
      socket.close(()=>resolve(port));
    });
  });
}

function waitForModel(promise,signal){
  if(!signal)return promise;
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const abort=()=>{cleanup();reject(signal.reason)};
    const cleanup=()=>signal.removeEventListener('abort',abort);
    signal.addEventListener('abort',abort,{once:true});
    promise.then(value=>{cleanup();resolve(value)},error=>{cleanup();reject(error)});
  });
}

function createLlama(env,{spawnProcess=spawn,request=fetch,poll=delay,allocatePort=freePort}={}){
  const executable=env.KAIROZ_LLAMA_SERVER;
  let model=env.KAIROZ_GGUF,previous=null;
  const stateFile=typeof env.KAIROZ_LLAMA_STATE==='string'&&path.isAbsolute(env.KAIROZ_LLAMA_STATE)?env.KAIROZ_LLAMA_STATE:null;
  const device=/^(Vulkan|CUDA)\d+$/.test(env.KAIROZ_LLAMA_DEVICE)?env.KAIROZ_LLAMA_DEVICE:null;
  const enabled=[executable,model].every(file=>typeof file==='string'&&path.isAbsolute(file)&&fs.existsSync(file));
  if(enabled&&stateFile){
    try{
      const stat=fs.lstatSync(stateFile);
      if(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=2048){
        const saved=JSON.parse(fs.readFileSync(stateFile,'utf8')),available=models();
        if(available.includes(saved.model)){
          model=path.join(path.dirname(model),saved.model);
          if(saved.previous!==saved.model&&available.includes(saved.previous))previous=path.join(path.dirname(model),saved.previous);
        }
      }
    }catch{} // Missing or stale preferences fall back to the configured model.
  }
  let child,starting,closed=false,idle,active=0,ready=false;
  const stop=()=>{clearTimeout(idle);child?.kill();child=null;starting=null;ready=false};
  async function start(){
    if(!enabled||closed)throw Error('Local GGUF unavailable');
    const port=await allocatePort(),key=randomBytes(32).toString('hex');
    if(closed)throw Error('Server closed');
    const url='http://127.0.0.1:'+port;
    const proc=spawnProcess(executable,['--model',model,'--host','127.0.0.1','--port',String(port),
      '--alias','kairoz-local','--no-webui','--parallel','1','--ctx-size','8192','--no-warmup','--reasoning','off',
      ...(device?['--device',device,'--gpu-layers','all']:[])],
      {windowsHide:true,shell:false,stdio:'ignore',env:{PATH:env.PATH,SystemRoot:env.SystemRoot,
        TEMP:env.TEMP,TMP:env.TMP,HOME:env.HOME,USERPROFILE:env.USERPROFILE,LLAMA_API_KEY:key}});
    child=proc;
    const reset=()=>{if(child===proc){child=null;starting=null;ready=false}};
    proc.once('error',reset);proc.once('exit',reset);
    const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
    const deadline=Date.now()+90000;
    while(Date.now()<deadline&&child===proc){
      await poll(250);
      try{
        const response=await request(url+'/v1/models',{headers,redirect:'error',signal:AbortSignal.timeout(1000)});
        if(response.ok&&(await response.json()).data?.some(m=>m.id==='kairoz-local')){
          ready=true;
          return {url,headers};
        }
        await response.body?.cancel();
      }catch{}
    }
    if(child===proc)stop();
    throw Error('Local model did not start');
  }
  async function chat(messages,cancel){
    cancel?.throwIfAborted();
    clearTimeout(idle);active++;
    try{
      starting??=start().catch(error=>{starting=null;throw error});
      const {url,headers}=await waitForModel(starting,cancel);
      const timeout=AbortSignal.timeout(90000);
      const signal=cancel?AbortSignal.any([timeout,cancel]):timeout;
      for(let attempt=0;attempt<2;attempt++){
        const response=await request(url+'/v1/chat/completions',{method:'POST',headers,
          body:JSON.stringify({messages,model:'kairoz-local',max_tokens:attempt?180:480,
            temperature:attempt?0.7:0.45,repeat_penalty:attempt?1.22:1.1,stream:false}),
          redirect:'error',signal});
        if(!response.ok)throw Error('Local completion failed');
        const content=(await response.json()).choices?.[0]?.message?.content;
        if(typeof content==='string'&&content.trim()&&!repeated(content))return content.trim();
      }
      throw Error('Local model gave repetitive output');
    }finally{
      active--;
      if(!active&&!closed)idle=setTimeout(stop,300000).unref();
    }
  }
  function models(){
    if(!enabled)return [];
    try{return fs.readdirSync(path.dirname(model),{withFileTypes:true})
      .filter(entry=>entry.isFile()&&!entry.isSymbolicLink()&&entry.name.endsWith('.gguf'))
      .map(entry=>entry.name).sort().slice(0,40);}catch{return []}
  }
  function select(name){
    if(closed)throw Error('Server closed');
    if(active||starting&&!ready)throw Error('Wait for the active request to finish.');
    if(!enabled||typeof name!=='string'||path.basename(name)!==name||!models().includes(name))throw Error('Choose an available GGUF model.');
    const target=path.join(path.dirname(model),name);
    if(target===model)return;
    if(stateFile){
      const temp=stateFile+'.'+randomBytes(8).toString('hex')+'.tmp';
      try{
        fs.writeFileSync(temp,JSON.stringify({model:name,previous:path.basename(model)}),{flag:'wx',mode:0o600});
        fs.renameSync(temp,stateFile);
      }catch{
        try{fs.unlinkSync(temp)}catch{}
        throw Error('Could not save model preference. The current model is unchanged.');
      }
    }
    stop();previous=model;model=target;
  }
  return {enabled,chat,select,info:()=>({enabled,loading:!!child&&!ready,loaded:ready,model:enabled?path.basename(model):null,
    previous:previous?path.basename(previous):null,models:models(),active,device,persistent:!!stateFile}),
    close(){closed=true;stop()}};
}
module.exports={createLlama};
