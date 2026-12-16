const {spawn}=require('node:child_process');
const path=require('node:path');
const namePattern=/^[a-zA-Z0-9_.:-]{1,100}$/;
function config(env=process.env) {
  if(!env.KAIROZ_MCP_COMMAND)return null;
  if(!path.isAbsolute(env.KAIROZ_MCP_COMMAND))throw Error('MCP command must be an absolute executable path.');
  let args=[],extra={};
  try{args=JSON.parse(env.KAIROZ_MCP_ARGS||'[]');extra=JSON.parse(env.KAIROZ_MCP_ENV||'{}');}catch{throw Error('Invalid MCP configuration.');}
  if(!Array.isArray(args)||args.length>20||args.some(a=>typeof a!=='string'||a.length>1000)||
    !extra||typeof extra!=='object'||Array.isArray(extra)||Object.entries(extra).some(([k,v])=>!/^[A-Z_][A-Z0-9_]{0,80}$/.test(k)||typeof v!=='string'||v.length>8000))
    throw Error('Invalid MCP configuration.');
  const allowed=new Set((env.KAIROZ_MCP_TOOLS||'').split(',').map(s=>s.trim()).filter(s=>namePattern.test(s)));
  const childEnv={};
  for(const key of ['PATH','SystemRoot','WINDIR','TEMP','TMP','HOME','USERPROFILE','LOCALAPPDATA'])if(env[key])childEnv[key]=env[key];
  return {command:env.KAIROZ_MCP_COMMAND,args,env:{...childEnv,...extra},allowed};
}
async function session(env,operation) {
  const cfg=config(env);if(!cfg)throw Error('MCP server is not configured.');
  const child=spawn(cfg.command,cfg.args,{stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true,env:cfg.env});
  const pending=new Map();let sequence=0,buffer='',failure=null,closed=false;
  function fail(error){if(failure)return;failure=error;for(const item of pending.values()){clearTimeout(item.timer);item.reject(error);}pending.clear();}
  function write(message){if(failure||closed)throw failure||Error('MCP connection closed.');child.stdin.write(JSON.stringify(message)+'\n',error=>{if(error)fail(error);});}
  child.on('error',fail);child.stdin.on('error',fail);child.on('exit',()=>{if(!closed)fail(Error('MCP server exited.'));});
  child.stderr.on('data',()=>{});
  child.stdout.setEncoding('utf8');
  child.stdout.on('data',chunk=>{
    buffer+=chunk;if(Buffer.byteLength(buffer)>1048576){fail(Error('MCP response too large.'));child.kill();return;}
    let end;
    while((end=buffer.indexOf('\n'))>=0) {
      const line=buffer.slice(0,end).trim();buffer=buffer.slice(end+1);if(!line)continue;
      let message;try{message=JSON.parse(line);}catch{fail(Error('Invalid MCP response.'));child.kill();return;}
      if(message.method&&message.id!==undefined) {
        try{write(message.method==='ping'?{jsonrpc:'2.0',id:message.id,result:{}}:{jsonrpc:'2.0',id:message.id,error:{code:-32601,message:'Method not supported'}});}catch{}
      } else if(message.id!==undefined&&pending.has(message.id)) {
        const item=pending.get(message.id);pending.delete(message.id);clearTimeout(item.timer);
        if(message.error)item.reject(Error('MCP request failed.'));else item.resolve(message.result);
      }
    }
  });
  function request(method,params={}) {
    return new Promise((resolve,reject)=>{
      const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('MCP request timed out.'));},30000);
      pending.set(id,{resolve,reject,timer});
      try{write({jsonrpc:'2.0',id,method,params});}catch(error){clearTimeout(timer);pending.delete(id);reject(error);}
    });
  }
  try {
    const init=await request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'KAIROZ',version:'1.0.0'}});
    if(!['2025-06-18','2025-03-26','2024-11-05'].includes(init?.protocolVersion))throw Error('Unsupported MCP protocol version.');
    write({jsonrpc:'2.0',method:'notifications/initialized'});
    return await operation({request,allowed:cfg.allowed});
  } finally {closed=true;fail(Error('MCP connection closed.'));child.stdin.end();child.kill();}
}
async function list(env=process.env) {
  return session(env,async({request,allowed})=>{
    const tools=[];let cursor;
    for(let i=0;i<5&&tools.length<100;i++) {
      const result=await request('tools/list',cursor?{cursor}:{});
      for(const tool of Array.isArray(result?.tools)?result.tools:[]) {
        if(!tool||typeof tool.name!=='string'||!namePattern.test(tool.name)||tools.length>=100)continue;
        tools.push({name:tool.name,description:String(tool.description||'').slice(0,500),
          inputSchema:JSON.stringify(tool.inputSchema||{}).length<20000?tool.inputSchema||{}:{},allowed:allowed.has(tool.name)});
      }
      cursor=result?.nextCursor;if(!cursor)break;
    }
    return tools;
  });
}
async function call(env,name,args) {
  const cfg=config(env);if(typeof name!=='string'||!cfg?.allowed.has(name)||!namePattern.test(name))throw Error('MCP tool is not allowed.');
  if(!args||typeof args!=='object'||Array.isArray(args)||JSON.stringify(args).length>16000)throw Error('Invalid MCP tool arguments.');
  return session(env,async({request})=>{
    const result=await request('tools/call',{name,arguments:args});
    const serialized=JSON.stringify(result);
    if(serialized.length>200000)throw Error('MCP tool output is too large.');
    return result;
  });
}
module.exports={config,list,call};
