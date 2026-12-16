const SCOPE=new URL(self.registration.scope);
const CACHE_PREFIX='kairoz-shell-'+encodeURIComponent(SCOPE.pathname)+'-';
const CACHE_NAME=CACHE_PREFIX+'v35';
const SHELL=['./','./index.html','./kairoz-core.js','./kairoz-documents.js','./kairoz-missions.js','./kairoz-knowledge.js','./kairoz-productivity.js','./kairoz-backup.js','./kairoz-workspace.js','./kairoz-theme.css','./kairoz-core-orb.svg','./manifest.webmanifest','./icon-192.svg','./icon-512.svg'];
const SHELL_URLS=new Set(SHELL.map(file=>new URL(file,SCOPE).href));

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll([...SHELL_URLS].map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==SCOPE.origin||!url.pathname.startsWith(SCOPE.pathname)||url.pathname.includes('/api/'))return;
  if(!SHELL_URLS.has(url.href)&&request.mode!=='navigate')return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME),cached=await cache.match(request);
    if(cached)return cached;
    try {
      const response=await fetch(request);
      if(response.ok&&SHELL_URLS.has(url.href))await cache.put(request,response.clone());
      return response;
    } catch {
      return request.mode==='navigate'?(await cache.match(new URL('index.html',SCOPE).href))||Response.error():Response.error();
    }
  })());
});
