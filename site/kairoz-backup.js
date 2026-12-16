(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.KairozBackup=api;
})(globalThis,function(){
  const keys=['kairoz-shortcuts-v1','kairoz-memory-v1','kairoz-memory-versions-v1','kairoz-history-v1','kairoz-documents-v1','kairoz-missions-v1','kairoz-productivity-v1','aura-reminders-v1'];
  const encode=new TextEncoder(), decode=new TextDecoder();
  function base64(bytes) {
    let s='';for(let i=0;i<bytes.length;i++) s+=String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function bytes(s) {return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
  async function derive(password,salt) {
    if(typeof password!=='string' || password.length<12) throw Error('Use a passphrase of at least 12 characters.');
    const material=await crypto.subtle.importKey('raw',encode.encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},material,
      {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function exportData(storage,password) {
    const data={};
    for(const key of keys) {const value=storage.getItem(key);if(value!==null)data[key]=value;}
    const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await derive(password,salt);
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encode.encode(JSON.stringify(data)));
    return JSON.stringify({version:1,salt:base64(salt),iv:base64(iv),data:base64(new Uint8Array(encrypted))});
  }
  async function decrypt(text,password) {
    if(text.length>8000000) throw Error('Backup is too large.');
    try {
      const file=JSON.parse(text);
      if(file.version!==1) throw Error();
      const salt=bytes(file.salt), iv=bytes(file.iv);
      if(salt.length!==16 || iv.length!==12) throw Error();
      const key=await derive(password,salt);
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,bytes(file.data));
      const data=JSON.parse(decode.decode(plain));
      if(!data || typeof data!=='object' || Array.isArray(data) ||
        Object.entries(data).some(([k,v])=>!keys.includes(k) || typeof v!=='string' || v.length>2000000)) throw Error();
      for(const value of Object.values(data)) if(!Array.isArray(JSON.parse(value))) throw Error();
      return data;
    } catch { throw Error('Cannot open backup. Check the passphrase and file.'); }
  }
  function restore(storage,data) {
    for(const [key,value] of Object.entries(data)) if(keys.includes(key)) storage.setItem(key,value);
  }
  return {exportData,decrypt,restore};
});
