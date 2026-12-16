const $=id=>document.getElementById(id);
let token=sessionStorage.getItem('kairoz-connect-token')||'';
let activeChat;
async function render(){
  $('pairPanel').hidden=!!token;$('handoffPanel').hidden=!token;$('localChat').hidden=true;
  if(!token){
    activeChat?.abort();$('answer').textContent='';$('question').value='';
    $('task').value='';$('file').value='';$('code').value='';return;
  }
  const session=token;
  try{
    const features=await post('/api/features',{});
    if(token===session)$('localChat').hidden=!features.chatEnabled;
  }catch(error){$('message').textContent=error.message}
}
async function post(url,body,signal) {
  signal?.throwIfAborted();
  const session=token;
  let payload=JSON.stringify(body),encoding;
  // Compress larger handoffs when the browser supports it and it saves bytes.
  if(url!=='/api/pair' && payload.length>2048 && typeof CompressionStream!=='undefined') {
    const plain=new Blob([payload]);
    const compressed=await new Response(plain.stream().pipeThrough(new CompressionStream('gzip'))).blob();
    if(compressed.size<plain.size){payload=compressed;encoding='gzip';}
  }
  const response=await fetch(url,{method:'POST',signal,headers:{'Content-Type':'application/json',
    ...(encoding?{'Content-Encoding':encoding}:{}),...(session?{Authorization:'Bearer '+session}:{})},body:payload});
  const data=await response.json();
  if(!response.ok) {
    if(response.status===401&&session===token){token='';sessionStorage.removeItem('kairoz-connect-token');render();}
    throw Error(data.error||'Request failed.');
  }
  return data;
}
$('pairForm').onsubmit=async e=>{
  e.preventDefault();
  try {const data=await post('/api/pair',{code:$('code').value});token=data.token;
    sessionStorage.setItem('kairoz-connect-token',token);render();$('message').textContent='Device paired.';}
  catch(error){$('message').textContent=error.message;}
};
$('taskForm').onsubmit=async e=>{
  e.preventDefault();
  try{await post('/api/handoff',{text:$('task').value});$('task').value='';$('message').textContent='Handoff sent.';}
  catch(error){$('message').textContent=error.message;}
};
$('fileForm').onsubmit=async e=>{
  e.preventDefault();const file=$('file').files[0];if(!file)return;
  try{
    if(file.size>5000000)throw Error('File exceeds 5 MB.');
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
    await post('/api/file',{name:file.name,data});$('file').value='';$('message').textContent='File sent.';
  }catch(error){$('message').textContent=error.message||'File transfer failed.';}
};
$('chatForm').onsubmit=async event=>{
  event.preventDefault();
  const question=$('question').value.trim();
  if(!question||activeChat)return;
  const controller=new AbortController();
  activeChat=controller;$('stopChat').hidden=false;$('ask').disabled=true;
  $('answer').textContent='PC-la reply ready aagudhu…';
  try{
    const data=await post('/api/local-chat',{question},controller.signal);
    if(!controller.signal.aborted)$('answer').textContent=data.answer;
  }catch(error){
    if(token)$('answer').textContent=controller.signal.aborted?'Reply stop panniten.':error.message;
  }finally{activeChat=null;$('stopChat').hidden=true;$('ask').disabled=false}
};
$('stopChat').onclick=()=>activeChat?.abort();
$('unpair').onclick=async()=>{
  const logout=post('/api/logout',{},AbortSignal.timeout(5000));
  token='';sessionStorage.removeItem('kairoz-connect-token');render();
  try{await logout;$('message').textContent='Device unpaired.'}
  catch{$('message').textContent='Session forgotten locally. Revoke sessions on the PC to disconnect fully.'}
};
render();
