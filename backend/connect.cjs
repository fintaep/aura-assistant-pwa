const https=require('node:https');
const fs=require('node:fs/promises');
const path=require('node:path');
const {gunzipSync}=require('node:zlib');
const {randomInt,randomBytes,randomUUID,timingSafeEqual}=require('node:crypto');
const {workspace}=require('./missions.cjs');
function decodeBody(buffer,encoding) {
  if(encoding && encoding!=='identity' && encoding!=='gzip')throw Error('Unsupported encoding.');
  const data=encoding==='gzip'?gunzipSync(buffer,{maxOutputLength:7000000}):buffer;
  if(data.length>7000000)throw Error('Request too large.');
  return JSON.parse(data.toString('utf8'));
}
function equal(a,b) {
  const x=Buffer.from(String(a)),y=Buffer.from(String(b));
  return x.length===y.length && timingSafeEqual(x,y);
}
function createPairing() {
  let code='',expires=0,attempts=0,windowStart=0;
  const tokens=new Map();
  function current() {
    if(Date.now()>=expires) {code=String(randomInt(100000,1000000));expires=Date.now()+600000;}
    return {code,expires};
  }
  function pair(input) {
    const now=Date.now();
    if(now-windowStart>60000){windowStart=now;attempts=0;}
    if(++attempts>5 || !equal(input,current().code)) return null;
    const token=randomBytes(32).toString('hex');
    tokens.set(token,now+43200000);
    code='';expires=0;
    return token;
  }
  function authorized(token) {
    const exp=tokens.get(token);
    if(!exp || exp<Date.now()){tokens.delete(token);return false;}
    return true;
  }
  function revoke(){tokens.clear();expires=0;}
  return {current,pair,authorized,revoke,forget:token=>tokens.delete(token)};
}
async function inbox(env) {
  const {state}=await workspace(env),dir=path.join(state,'inbox');
  await fs.mkdir(dir,{recursive:true});
  const stat=await fs.lstat(dir);
  if(!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Unsafe inbox');
  return dir;
}
async function listInbox(env) {
  const dir=await inbox(env),names=(await fs.readdir(dir)).filter(n=>/^[0-9a-f-]{36}\.json$/.test(n)).slice(0,100);
  const result=[];
  for(const name of names) {
    try {
      const file=path.join(dir,name),stat=await fs.lstat(file);
      if(!stat.isFile() || stat.isSymbolicLink() || stat.size>20000)continue;
      const data=JSON.parse(await fs.readFile(file,'utf8'));
      result.push({id:data.id,name:data.name,text:data.text,created:data.created});
    } catch {}
  }
  return result.sort((a,b)=>String(b.created).localeCompare(String(a.created)));
}
async function readFile(env,id) {
  if(!/^[0-9a-f-]{36}$/.test(id||''))throw Error('Invalid file ID.');
  const dir=await inbox(env),file=path.join(dir,id+'.upload'),stat=await fs.lstat(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>5000000)throw Error('Invalid file.');
  return fs.readFile(file);
}
async function startConnect(env=process.env,{port=3211,bind='0.0.0.0',llama=null}={}) {
  if(env.KAIROZ_CONNECT!=='1') return null;
  if(!env.KAIROZ_CONNECT_HOST || !env.KAIROZ_TLS_CERT || !env.KAIROZ_TLS_KEY || !env.KAIROZ_WORKSPACE)
    throw Error('Connect requires host, TLS certificate, TLS key and workspace.');
  const host=env.KAIROZ_CONNECT_HOST.toLowerCase();
  if(!/^[a-zA-Z0-9.-]+$/.test(host)) throw Error('Invalid Connect host.');
  const tls={cert:await fs.readFile(env.KAIROZ_TLS_CERT),key:await fs.readFile(env.KAIROZ_TLS_KEY)};
  const pairing=createPairing();
  const chatEnabled=env.KAIROZ_CONNECT_CHAT==='1'&&!!llama?.enabled;
  let chatController=null,chatOwner=null;
  const revoke=pairing.revoke;
  pairing.revoke=()=>{revoke();chatController?.abort()};
  let origin,listenPort;
  const server=https.createServer(tls,async(req,res)=>{
    const send=(status,data,type='application/json')=>{
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'"});
      res.end(type==='application/json'?JSON.stringify(data):data);
    };
    if(req.headers.host!==host+':'+listenPort || (req.headers.origin && req.headers.origin!==origin) ||
      req.headers['sec-fetch-site']==='cross-site') return send(403,{error:'Invalid origin'});
    try {
      const assets={'/':['connect.html','text/html; charset=utf-8'],'/connect.js':['connect.js','text/javascript; charset=utf-8'],
        '/connect.css':['connect.css','text/css; charset=utf-8']};
      if(req.method==='GET' && assets[req.url]) {
        const [file,type]=assets[req.url];
        return send(200,await fs.readFile(path.join(__dirname,'../site',file)),type);
      }
      if(req.method!=='POST' || req.headers.origin!==origin ||
        !/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) return send(403,{error:'Request denied'});
      const bearer=(req.headers.authorization||'').replace(/^Bearer /,'');
      if(req.url!=='/api/pair' && !pairing.authorized(bearer))
        return send(401,{error:'Pair this device first'});
      if(req.url==='/api/logout'){
        pairing.forget(bearer);
        if(chatOwner===bearer)chatController?.abort();
        return send(200,{ok:true});
      }
      if(req.url==='/api/features')return send(200,{chatEnabled});
      let size=0;const chunks=[];
      const limit=req.url==='/api/file'?7000000:16000;
      for await(const chunk of req){size+=chunk.length;if(size>limit)return send(413,{error:'Request too large'});chunks.push(chunk);}
      const body=decodeBody(Buffer.concat(chunks),req.headers['content-encoding']);
      if(req.url==='/api/pair') {
        const token=pairing.pair(body.code);
        return token?send(200,{token}):send(403,{error:'Invalid or expired code'});
      }
      if(!pairing.authorized(bearer))return send(401,{error:'Pair this device first'});
      if(req.url==='/api/local-chat'){
        if(!chatEnabled)return send(403,{error:'Desktop chat is disabled.'});
        if(chatController)return send(429,{error:'Another device is using the model. Try again shortly.'});
        if(typeof body?.question!=='string'||!body.question.trim()||body.question.length>2000)
          return send(400,{error:'Enter a question up to 2,000 characters.'});
        const controller=new AbortController();
        chatController=controller;
        chatOwner=bearer;
        res.once('close',()=>controller.abort());
        try{
          const answer=await llama.chat([
            {role:'system',content:'You are KAIROZ. Reply briefly in natural conversational Tanglish, using spoken Tamil written in Latin letters mixed with English. Preserve code. You cannot perform device actions.'},
            {role:'user',content:body.question.trim()}
          ],controller.signal);
          if(!pairing.authorized(bearer))return send(401,{error:'Session expired.'});
          return send(200,{answer});
        }catch{return send(503,{error:'Desktop AI unavailable.'})}
        finally{chatController=null;chatOwner=null}
      }
      if(req.url==='/api/handoff') {
        if(typeof body.text!=='string'||!body.text.trim()||body.text.length>10000) return send(400,{error:'Invalid task'});
        const dir=await inbox(env),id=randomUUID();
        await fs.writeFile(path.join(dir,id+'.json'),JSON.stringify({id,text:body.text,created:new Date().toISOString()}),{flag:'wx',mode:0o600});
        return send(200,{id});
      }
      if(req.url==='/api/file') {
        if(typeof body.name!=='string'||typeof body.data!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(body.data))
          return send(400,{error:'Invalid file'});
        const data=Buffer.from(body.data,'base64');
        if(data.length>5000000) return send(413,{error:'File too large'});
        const dir=await inbox(env),id=randomUUID(),name=path.basename(body.name.replace(/\\/g,'/')).slice(0,120);
        await fs.writeFile(path.join(dir,id+'.upload'),data,{flag:'wx',mode:0o600});
        await fs.writeFile(path.join(dir,id+'.json'),JSON.stringify({id,name,created:new Date().toISOString()}),{flag:'wx',mode:0o600});
        return send(200,{id});
      }
      return send(404,{error:'Not found'});
    } catch {return send(400,{error:'Connect request failed'});}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,bind,resolve)});
  listenPort=server.address().port;origin='https://'+host+':'+listenPort;
  server.once('close',()=>chatController?.abort());
  return {server,pairing,origin};
}
module.exports={createPairing,startConnect,listInbox,readFile,decodeBody};
