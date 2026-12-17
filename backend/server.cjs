const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const providers = require('./providers.cjs');
const missions = require('./missions.cjs');
const {createMonitor,processes,hardware}=require('./system-status.cjs');
const scheduler=require('./scheduler.cjs');
const home=require('./home-assistant.cjs');
const connect=require('./connect.cjs');
const studio=require('./studio.cjs');
const modelRouter=require('./model-router.cjs');
const agents=require('./agents.cjs');
const mcp=require('./mcp.cjs');
const {telemetry}=require('./telemetry.cjs');
const semantic=require('./semantic.cjs');
const {createLlama}=require('./llama.cjs');
const skills=require('./skills.cjs');
const {createStore}=require('./agent-state.cjs');
const site = path.resolve(__dirname, '../site');
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/kairoz-theme.css', ['kairoz-theme.css', 'text/css; charset=utf-8']],
  ['/kairoz-core-orb.svg', ['kairoz-core-orb.svg', 'image/svg+xml']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/kairoz-core.js', ['kairoz-core.js', 'text/javascript; charset=utf-8']],
  ['/kairoz-documents.js', ['kairoz-documents.js', 'text/javascript; charset=utf-8']],
  ['/kairoz-missions.js', ['kairoz-missions.js', 'text/javascript; charset=utf-8']],
  ['/kairoz-knowledge.js', ['kairoz-knowledge.js', 'text/javascript; charset=utf-8']],
  ['/kairoz-productivity.js', ['kairoz-productivity.js', 'text/javascript; charset=utf-8']],
  ['/kairoz-backup.js', ['kairoz-backup.js', 'text/javascript; charset=utf-8']],
  ['/kairoz-workspace.js', ['kairoz-workspace.js', 'text/javascript; charset=utf-8']],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json']],
  ['/icon-192.svg', ['icon-192.svg', 'image/svg+xml']],
  ['/icon-512.svg', ['icon-512.svg', 'image/svg+xml']],
  ['/aura-orb-reference.mp4', ['aura-orb-reference.mp4', 'video/mp4']]
]);
function createServer({fetcher = fetch, env = process.env, connectService = null,llama=createLlama(env),serveUi=false} = {}) {
  const uiOrigin=env.KAIROZ_UI_ORIGIN||null;
  if(uiOrigin){const u=new URL(uiOrigin);if(u.protocol!=='http:'||!['localhost','127.0.0.1'].includes(u.hostname)||u.origin!==uiOrigin)throw Error('Use an exact local HTTP origin for KAIROZ_UI_ORIGIN.');}
  const monitor=createMonitor(env);
  const state=createStore(env);
  const server = http.createServer(async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify(data));
    };
    const port = server.address()?.port;
    const hosts = ['127.0.0.1:' + port, 'localhost:' + port];
    if (!hosts.includes(req.headers.host)) return send(403, {error:'Invalid host'});
    const trustedOrigin=req.headers.origin==='http://'+req.headers.host||(!!uiOrigin&&req.headers.origin===uiOrigin);
    if(req.headers.origin&&!trustedOrigin)return send(403,{error:'Invalid origin'});
    if(req.headers['sec-fetch-site']==='cross-site'&&!trustedOrigin)return send(403,{error:'Cross-site request denied'});
    if(uiOrigin&&req.headers.origin===uiOrigin){
      res.setHeader('Access-Control-Allow-Origin',uiOrigin);res.setHeader('Vary','Origin');
      if(req.method==='OPTIONS'){
        if(!['GET','POST'].includes(req.headers['access-control-request-method']))return send(403,{error:'Method not allowed'});
        const headers=(req.headers['access-control-request-headers']||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
        if(headers.some(h=>h!=='content-type'))return send(403,{error:'Header not allowed'});
        res.setHeader('Access-Control-Allow-Methods','GET, POST');res.setHeader('Access-Control-Allow-Headers','Content-Type');
        res.writeHead(204);return res.end();
      }
    }
    if(req.method==='GET'&&req.url==='/api/health')return send(200,{service:'kairoz-agent',apiVersion:1,mode:serveUi?'desktop':'headless'});
    if(req.method==='GET'&&(req.url==='/api/sessions'||req.url.startsWith('/api/sessions?')||req.url==='/api/memory')){
      try{
        if(req.url==='/api/memory')return send(200,await state.memory());
        const id=new URL(req.url,'http://localhost').searchParams.get('id');
        return send(200,id?await state.get(id):{sessions:await state.list()});
      }catch(error){return send(400,{error:error.message})}
    }
    if(req.method==='POST'&&['/api/sessions','/api/sessions/delete','/api/memory'].includes(req.url)){
      if(!trustedOrigin||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(403,{error:'Same-origin JSON required'});
      try{
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>4096)return send(413,{error:'Request too large'});chunks.push(chunk)}
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(!body||typeof body!=='object'||Array.isArray(body))throw Error('JSON object required.');
        if(req.url==='/api/memory')return send(200,await state.memoryChange(body));
        if(req.url==='/api/sessions/delete')return send(200,await state.remove(body.id));
        return send(201,await state.create(body.title));
      }catch(error){return send(400,{error:error.message})}
    }
    if(req.method==='GET'&&(req.url==='/api/skills'||req.url.startsWith('/api/skills?'))){
      if(!env.KAIROZ_WORKSPACE)return send(200,{enabled:false,skills:[]});
      try{
        const id=new URL(req.url,'http://localhost').searchParams.get('id');
        return send(200,id?await skills.read(env,id):{enabled:true,skills:await skills.list(env)});
      }catch{return send(400,{error:'Skill unavailable. Check the configured workspace.'})}
    }
    if(req.method==='POST'&&req.url==='/api/skills'){
      if(!trustedOrigin||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))
        return send(403,{error:'Same-origin JSON required'});
      try{
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>24000)return send(413,{error:'Skill too large'});chunks.push(chunk)}
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        return send(201,await skills.create(env,body.id,body.content));
      }catch{return send(400,{error:'Could not save skill. Use a new lowercase name and a SKILL.md under 16 KB.'})}
    }
    if(req.method==='GET' && req.url==='/api/mcp/status') {
      try{return send(200,{configured:!!mcp.config(env)});}catch{return send(200,{configured:false});}
    }
    if(req.method==='GET' && req.url==='/api/mcp/tools') {
      try{return send(200,{tools:await mcp.list(env)});}catch{return send(400,{error:'MCP server unavailable. Check its configuration.'});}
    }
    if(req.method==='POST' && req.url==='/api/mcp/call') {
      if(!trustedOrigin || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))
        return send(403,{error:'Same-origin JSON required'});
      try {
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>20000)return send(413,{error:'Request too large'});chunks.push(chunk);}
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(body.confirmed!==true)return send(400,{error:'Confirmation required'});
        return send(200,{result:await mcp.call(env,body.name,body.arguments)});
      } catch{return send(400,{error:'MCP tool call failed or is not allowed.'});}
    }
    if(req.method==='GET' && req.url==='/api/connect-info')
      return send(200,connectService?{enabled:true,url:connectService.origin,...connectService.pairing.current()}:{enabled:false});
    if(req.method==='GET' && req.url==='/api/studio/status')
      return send(200,{enabled:!!env.KAIROZ_WORKSPACE,afterEffects:!!env.KAIROZ_AFTERFX,blender:!!env.KAIROZ_BLENDER,captions:!!env.KAIROZ_WHISPER});
    if(req.method==='GET' && req.url.startsWith('/api/studio/assets')) {
      try {
        const params=new URL(req.url,'http://localhost').searchParams;
        return send(200,await studio.assets(env,{query:params.get('query')||''}));
      } catch{return send(400,{error:'Project assets unavailable'});}
    }
    if(req.method==='GET' && req.url.startsWith('/api/studio/artifact?')) {
      try {
        const params=new URL(req.url,'http://localhost').searchParams,ext=params.get('ext');
        const {data}=await studio.artifact(env,params.get('id'),ext);
        res.writeHead(200,{'Content-Type':['jpg','png'].includes(ext)?'image/'+(ext==='jpg'?'jpeg':'png'):ext==='xml'?'application/xml; charset=utf-8':ext==='srt'?'application/x-subrip; charset=utf-8':ext==='json'?'application/json; charset=utf-8':'application/octet-stream',
          ...(['jsx','xml','srt','json'].includes(ext)?{'Content-Disposition':'attachment'}:{}),'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});
        return res.end(data);
      } catch{return send(404,{error:'Artifact unavailable'});}
    }
    if(req.method==='POST' && ['/api/studio/prepare','/api/studio/launch','/api/studio/blender','/api/studio/captions','/api/studio/inspect','/api/studio/color'].includes(req.url)) {
      if(!trustedOrigin || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))
        return send(403,{error:'Same-origin JSON required'});
      try {
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>4096)return send(413,{error:'Request too large'});chunks.push(chunk);}
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(req.url==='/api/studio/launch') {
          if(body.confirmed!==true)return send(400,{error:'Confirmation required'});
          await studio.launch(env,body.id);return send(200,{launched:true});
        }
        if(req.url==='/api/studio/blender') {
          if(body.confirmed!==true)return send(400,{error:'Confirmation required'});
          await studio.launchBlender(env,body.id);return send(200,{rendered:true});
        }
        if(req.url==='/api/studio/captions')return send(200,await studio.captions(env,body));
        if(req.url==='/api/studio/inspect')return send(200,await studio.inspect(env,body));
        if(req.url==='/api/studio/color')return send(200,await studio.colorAssist(env,body));
        return send(200,await studio.prepare(env,{relative:body.relative,title:body.title}));
      } catch{return send(400,{error:'Studio operation failed. Check the workspace video and tool configuration.'});}
    }
    if(req.method==='GET' && req.url==='/api/connect-inbox') {
      if(!connectService)return send(200,{items:[]});
      try{return send(200,{items:await connect.listInbox(env)});}
      catch{return send(400,{error:'Inbox unavailable'});}
    }
    if(req.method==='GET' && req.url.startsWith('/api/connect-file?') && connectService) {
      try {
        const id=new URL(req.url,'http://localhost').searchParams.get('id');
        const data=await connect.readFile(env,id);
        res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment',
          'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        return res.end(data);
      } catch{return send(404,{error:'File unavailable'});}
    }
    if(req.method==='POST' && req.url==='/api/connect-revoke') {
      if(!trustedOrigin || !connectService)return send(403,{error:'Request denied'});
      connectService.pairing.revoke();return send(200,{ok:true});
    }
    if(req.method==='GET' && req.url==='/api/telemetry')return send(200,await telemetry());
    if (req.method === 'GET' && req.url === '/api/system-status') {
      try { return send(200,await monitor()); }
      catch { return send(503,{error:'System status unavailable'}); }
    }
    if(req.method==='GET' && req.url==='/api/hardware') {
      try{return send(200,await hardware());}
      catch{return send(503,{error:'Hardware details unavailable'});}
    }
    if(req.method==='GET' && req.url==='/api/llama-runtime')return send(200,llama.info());
    if(req.method==='POST' && req.url==='/api/llama-model'){
      if(!trustedOrigin||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(403,{error:'Same-origin JSON required'});
      try{
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>1024)return send(413,{error:'Request too large'});chunks.push(chunk)}
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        llama.select(body.name);
        return send(200,llama.info());
      }catch{return send(400,{error:'Model switch unavailable. Stop active requests and choose an installed GGUF file.'})}
    }
    if(req.method==='GET' && req.url==='/api/ollama-runtime') {
      try {
        const response=await fetcher('http://127.0.0.1:11434/api/ps',{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000)});
        if(!response.ok)throw Error();
        const data=await response.json();
        const models=(Array.isArray(data.models)?data.models:[]).slice(0,50).map(item=>({name:String(item.name||'Unknown').slice(0,100),
          sizeBytes:Number(item.size)||0,vramBytes:Number(item.size_vram)||0}));
        return send(200,{models});
      } catch{return send(503,{error:'Ollama runtime unavailable'});}
    }
    if(req.method==='GET' && req.url==='/api/processes') {
      try{return send(200,{processes:await processes()});}
      catch{return send(503,{error:'Process diagnostics unavailable'});}
    }
    if(req.method==='GET' && req.url==='/api/home') {
      try{return send(200,await home.states(env,fetcher));}
      catch{return send(502,{error:'Home Assistant unavailable'});}
    }
    if(req.method==='POST' && req.url==='/api/home') {
      if(!trustedOrigin || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))
        return send(403,{error:'Same-origin JSON required'});
      try {
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>4096)return send(413,{error:'Request too large'});chunks.push(chunk);}
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(body.confirmed!==true)return send(400,{error:'Confirmation required'});
        if(body.steps!==undefined)return send(200,await home.runRoutine(env,body.steps,fetcher));
        await home.setState(env,body.entity,body.on,fetcher);
        return send(200,{ok:true});
      } catch{return send(400,{error:'Device action failed or is not allowed'});}
    }
    if(req.method==='GET' && req.url==='/api/schedules') {
      try{return send(200,{schedules:await scheduler.read(env)});}
      catch{return send(400,{error:'Workspace schedules unavailable'});}
    }
    if(req.method==='POST' && req.url==='/api/schedules') {
      if(!trustedOrigin || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))
        return send(403,{error:'Same-origin JSON required'});
      try {
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>4096)return send(413,{error:'Request too large'});chunks.push(chunk);}
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(body.action==='add') await scheduler.add(env,body.query,body.minutes);
        else if(body.action==='remove' && typeof body.id==='string') await scheduler.remove(env,body.id);
        else return send(400,{error:'Invalid schedule action'});
        return send(200,{schedules:await scheduler.read(env)});
      } catch {return send(400,{error:'Could not update schedules'});}
    }
    if(req.method==='POST' && req.url==='/api/semantic-search'){
      if(!trustedOrigin || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))
        return send(403,{error:'Same-origin JSON required'});
      try{
        let size=0;const chunks=[];
        for await(const chunk of req){
          size+=chunk.length;
          if(size>400000)return send(413,{error:'Search too large'});
          chunks.push(chunk);
        }
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        return send(200,{ranked:await semantic.rank(body,fetcher)});
      }catch{return send(400,{error:'Semantic search unavailable. Check the installed Ollama embedding model.'})}
    }
    if (req.method === 'POST' && req.url === '/api/vision') {
      if(!trustedOrigin || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))
        return send(403,{error:'Same-origin JSON required'});
      try {
        let size=0;const chunks=[];
        for await(const chunk of req) {
          size+=chunk.length;if(size>6000000) return send(413,{error:'Image too large'});
          chunks.push(chunk);
        }
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(!/^[a-zA-Z0-9_.:/-]{1,100}$/.test(body.model||'') ||
          typeof body.prompt!=='string' || body.prompt.length>1000 ||
          typeof body.image!=='string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.image))
          return send(400,{error:'Invalid image request'});
        const image=Buffer.from(body.image,'base64');
        if(!(image.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) ||
          image.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))))
          return send(400,{error:'Use a PNG or JPEG image'});
        const response=await fetcher('http://127.0.0.1:11434/api/chat',{
          method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
          body:JSON.stringify({model:body.model,stream:false,messages:[{role:'user',content:'Reply in natural Tanglish using Latin letters. Keep extracted text exact.\n'+body.prompt,images:[body.image]}]}),
          signal:AbortSignal.timeout(120000)
        });
        if(!response.ok) return send(502,{error:'Local vision model unavailable'});
        const data=await response.json();
        return send(200,{text:typeof data.message?.content==='string'?data.message.content:''});
      } catch {return send(502,{error:'Local vision model unavailable'});}
    }
    if (req.method === 'GET' && req.url === '/api/mission-status')
      return send(200, {enabled:!!env.KAIROZ_WORKSPACE});
    if (req.method === 'GET' && req.url === '/api/mission-history') {
      try { return send(200,{runs:await missions.list(env)}); }
      catch { return send(400,{error:'Workspace unavailable'}); }
    }
    if (req.method === 'POST' && req.url === '/api/mission-run') {
      if (!trustedOrigin || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
        return send(403, {error:'Same-origin JSON required'});
      try {
        let size=0;const chunks=[];
        for await (const chunk of req) {
          size+=chunk.length;
          if(size>4096) return send(413,{error:'Request too large'});
          chunks.push(chunk);
        }
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        return send(200,await missions.execute({query:body.query,id:body.id},env));
      } catch { return send(400,{error:'Mission could not start. Check workspace configuration and permissions.'}); }
    }
    if (req.method === 'GET' && req.url === '/api/providers') return send(200, {providers:providers.configured(env)});
    if (req.method === 'GET' && req.url === '/api/models') {
      const local=llama.enabled?['llama.cpp']:[];
      try {
        const upstream=await fetcher('http://127.0.0.1:11434/api/tags',{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000)});
        if(!upstream.ok)return send(200,{models:local});
        const data=await upstream.json();
        return send(200,{models:local.concat(Array.isArray(data.models)?data.models.map(item=>item.name).filter(name=>typeof name==='string'):[])});
      } catch {return send(200,{models:local});}
    }
    if(req.method==='POST' && req.url==='/api/models/pull') {
      if(!trustedOrigin || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))
        return send(403,{error:'Same-origin JSON required'});
      try {
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>4096)return send(413,{error:'Request too large'});chunks.push(chunk);}
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(typeof body.model!=='string'||['auto','llama.cpp'].includes(body.model)||!/^[a-zA-Z0-9_.:/-]{1,100}$/.test(body.model))
          return send(400,{error:'Enter a valid Ollama model name.'});
        const response=await fetcher('http://127.0.0.1:11434/api/pull',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({model:body.model,stream:false}),redirect:'error',signal:AbortSignal.timeout(1800000)});
        if(!response.ok)return send(502,{error:'Ollama could not install the model.'});
        await response.json();
        return send(200,{model:body.model,installed:true});
      } catch {return send(502,{error:'Ollama model download failed or timed out.'});}
    }
    if(req.method==='POST' && req.url==='/api/agents/run') {
      if(!trustedOrigin || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))
        return send(403,{error:'Same-origin JSON required'});
      try {
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>8192)return send(413,{error:'Task too large'});chunks.push(chunk);}
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const controller=new AbortController();
        res.once('close',()=>controller.abort());
        const skill=body.skill?await skills.read(env,body.skill):undefined;
        let release;
        try{
          if(body.sessionId){
            try{release=state.claim(body.sessionId)}catch(error){return send(409,{error:error.message})}
          }
          let context='';
          try{if(state.configured||body.sessionId)context=await state.context(body.sessionId,body.useMemory!==false)}
          catch{return send(400,{error:'Session or saved context unavailable.'})}
          const result=await agents.execute({question:body.question,fetcher,llama,preferred:body.model,signal:controller.signal,skill,context});
          controller.signal.throwIfAborted();
          if(body.sessionId){
            try{await state.append(body.sessionId,body.question,result.answer)}
            catch{return send(409,{error:'The session was deleted or could not be saved.'})}
            result.sessionId=body.sessionId;
          }
          return send(200,result);
        }finally{release?.()}
      } catch(error){return send(502,{error:error.message==='Enter a task under 2,400 characters.'?error.message:'Local agent team unavailable. Check Ollama and its installed models.'});}
    }
    if (req.method === 'POST' && ['/api/chat','/api/provider-chat'].includes(req.url)) {
      if (!trustedOrigin || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
        return send(403, {error:'Same-origin JSON required'});
      try {
        let size = 0;
        const chunks = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 131072) return send(413, {error:'Request too large'});
          chunks.push(chunk);
        }
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > 12 ||
          !body.messages.every(m => m && ['system','user','assistant'].includes(m.role) && typeof m.content === 'string' && m.content.length <= 32000))
          return send(400, {error:'Invalid chat request'});
        const controller=new AbortController();
        res.once('close',()=>controller.abort());
        if (req.url === '/api/provider-chat') {
          if (!providers.configured(env).some(p=>p.id===body.provider)) return send(400, {error:'Provider not configured'});
          const content=await providers.complete(body.provider,body.messages,{env,fetcher,signal:controller.signal});
          return send(200, {message:{content}});
        }
        if (!/^[a-zA-Z0-9_.:/-]{1,100}$/.test(body.model || '')) return send(400, {error:'Invalid model'});
        let model=body.model,messages=body.messages;
        if(model==='llama.cpp'){
          if(!llama.enabled)return send(503,{error:'GGUF runtime unavailable'});
          return send(200,{message:{content:await llama.chat(messages,controller.signal)}});
        }
        if(model==='auto') {
          let selected;
          try{
            const tags=await fetcher('http://127.0.0.1:11434/api/tags',{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000)});
            if(!tags.ok)throw Error();
            selected=modelRouter.choose((await tags.json()).models,body.messages);
          }catch{
            if(llama.enabled)return send(200,{message:{content:await llama.chat(messages,controller.signal)}});
            return send(502,{error:'No local chat model available'});
          }
          model=selected.model;
          if(selected.task==='reasoning') {
            const guidance='For this reasoning task, check the assumptions and work through the problem carefully. Return the conclusion with a brief, useful explanation. Do not claim external research or device actions.';
            messages=messages[0]?.role==='system'? [{...messages[0],content:messages[0].content+' '+guidance},...messages.slice(1)]:[{role:'system',content:guidance},...messages];
          }
        }
        const upstream = await fetcher('http://127.0.0.1:11434/api/chat', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({model, messages, stream:false}),
          redirect:'error', signal:AbortSignal.any([controller.signal,AbortSignal.timeout(60000)])
        });
        if (!upstream.ok) return send(502, {error:'Ollama request failed'});
        const result = await upstream.json();
        return send(200, {message:{content:typeof result.message?.content === 'string' ? result.message.content : ''}});
      } catch { return send(502, {error:'AI provider unavailable'}); }
    }
    const asset = serveUi && req.method === 'GET' && assets.get(req.url);
    if (!asset) return send(404, {error:'Not found'});
    res.writeHead(200, {'Content-Type':asset[1], 'X-Content-Type-Options':'nosniff', 'Cache-Control':'no-cache'});
    fs.createReadStream(path.join(site, asset[0])).on('error', () => res.destroy()).pipe(res);
  });
  server.once('close',()=>llama.close());
  return server;
}
async function start({serveUi=false,port=Number(process.env.KAIROZ_PORT||3212)}={}){
    if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid KAIROZ_PORT');
    const runtime=path.resolve(__dirname,'../../KAIROZ-Runtime');
    const vulkan=path.join(runtime,'llama-vulkan','llama-server.exe');
    if(!process.env.KAIROZ_LLAMA_SERVER&&fs.existsSync(vulkan)){
      process.env.KAIROZ_LLAMA_SERVER=vulkan;
      process.env.KAIROZ_LLAMA_DEVICE||='Vulkan0';
    }
    process.env.KAIROZ_LLAMA_SERVER||=path.join(runtime,'llama-b13361','llama-server.exe');
    const preferred=path.join(runtime,'Qwen3.5-4B.gguf');
    if(!process.env.KAIROZ_GGUF&&fs.existsSync(runtime))process.env.KAIROZ_LLAMA_STATE||=path.join(runtime,'model-selection.json');
    process.env.KAIROZ_GGUF||=fs.existsSync(preferred)?preferred:path.join(runtime,'qwen.gguf');
    const llama=createLlama(process.env);
    const connectService=await connect.startConnect(process.env,{llama});
    const server=createServer({connectService,llama,serveUi});
    server.on('error',error=>{console.error('KAIROZ server:',error.message);process.exitCode=1;connectService?.server.close();});
    server.listen(port,'127.0.0.1',()=>{
      const stopScheduler=scheduler.start(process.env);
      server.once('close',stopScheduler);
      console.log('KAIROZ '+(serveUi?'desktop':'agent API')+': http://127.0.0.1:'+port);
    });
    return server;
}
if(require.main===module)start().catch(error=>{console.error('KAIROZ startup:',error.message);process.exitCode=1});
module.exports={createServer,start};
