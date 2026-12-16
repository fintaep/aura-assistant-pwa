const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {existsSync}=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const https=require('node:https');
const {execFileSync}=require('node:child_process');
const {startConnect}=require('../backend/connect.cjs');
test('paired HTTPS chat rejects other origins, prevents overlap and revokes active requests',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'kairoz-tls-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const openssl=process.platform==='win32'&&existsSync('C:/Program Files/Git/usr/bin/openssl.exe')?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl';
  execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-keyout',path.join(dir,'key.pem'),'-out',path.join(dir,'cert.pem')],{stdio:'ignore',windowsHide:true});
  let started,release;
  const began=new Promise(resolve=>{started=resolve});
  const llama={enabled:true,chat:async(messages,signal)=>{
    assert.equal(messages.at(-1).content,'Hello');
    started();
    return new Promise((resolve,reject)=>{
      release=()=>resolve('Vanakkam');
      signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true});
    });
  }};
  const service=await startConnect({KAIROZ_CONNECT:'1',KAIROZ_CONNECT_CHAT:'1',KAIROZ_CONNECT_HOST:'localhost',
    KAIROZ_WORKSPACE:dir,KAIROZ_TLS_CERT:path.join(dir,'cert.pem'),KAIROZ_TLS_KEY:path.join(dir,'key.pem')},
    {port:0,bind:'127.0.0.1',llama});
  t.after(()=>new Promise(resolve=>service.server.close(resolve)));
  function post(route,body={},token,origin=service.origin){
    return new Promise((resolve,reject)=>{
      const req=https.request({hostname:'127.0.0.1',port:service.server.address().port,path:route,
        method:'POST',rejectUnauthorized:false,headers:{Host:new URL(service.origin).host,
          Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}},res=>{
        let data='';res.on('data',chunk=>data+=chunk);res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(data)}));
      });
      req.on('error',reject);req.end(JSON.stringify(body));
    });
  }
  assert.equal((await post('/api/local-chat',{question:'Hello'})).status,401);
  const token=(await post('/api/pair',{code:service.pairing.current().code})).data.token;
  assert.equal((await post('/api/features',{},token)).data.chatEnabled,true);
  assert.equal((await post('/api/local-chat',{question:'Hello'},token,'https://example.com')).status,403);
  const pending=post('/api/local-chat',{question:'Hello'},token);
  await began;
  assert.equal((await post('/api/local-chat',{question:'Hello'},token)).status,429);
  release();
  assert.equal((await pending).data.answer,'Vanakkam');
  const beganAgain=new Promise(resolve=>{started=resolve});
  const active=post('/api/local-chat',{question:'Hello'},token);
  await beganAgain;
  await post('/api/logout',{},token);
  assert.ok([401,503].includes((await active).status));
  assert.equal((await post('/api/features',{},token)).status,401);
});
