const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const providers = require('../backend/providers.cjs');
const site = path.resolve(__dirname, '../site');
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/kairoz-theme.css', ['kairoz-theme.css', 'text/css; charset=utf-8']],
  ['/kairoz-core-orb.svg', ['kairoz-core-orb.svg', 'image/svg+xml']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/kairoz-core.js', ['kairoz-core.js', 'text/javascript; charset=utf-8']],
  ['/kairoz-missions.js', ['kairoz-missions.js', 'text/javascript; charset=utf-8']],
  ['/kairoz-knowledge.js', ['kairoz-knowledge.js', 'text/javascript; charset=utf-8']],
  ['/kairoz-workspace.js', ['kairoz-workspace.js', 'text/javascript; charset=utf-8']],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json']],
  ['/icon-192.svg', ['icon-192.svg', 'image/svg+xml']],
  ['/icon-512.svg', ['icon-512.svg', 'image/svg+xml']],
  ['/aura-orb-reference.mp4', ['aura-orb-reference.mp4', 'video/mp4']]
]);
function createServer({fetcher = fetch, env = process.env} = {}) {
  const server = http.createServer(async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify(data));
    };
    const port = server.address()?.port;
    const hosts = ['127.0.0.1:' + port, 'localhost:' + port];
    if (!hosts.includes(req.headers.host)) return send(403, {error:'Invalid host'});
    if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return send(403, {error:'Invalid origin'});
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, {error:'Cross-site request denied'});
    if (req.method === 'GET' && req.url === '/api/providers') return send(200, {providers:providers.configured(env)});
    if (req.method === 'POST' && ['/api/chat','/api/provider-chat'].includes(req.url)) {
      if (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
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
        if (req.url === '/api/provider-chat') {
          if (!providers.configured(env).some(p=>p.id===body.provider)) return send(400, {error:'Provider not configured'});
          const content=await providers.complete(body.provider,body.messages,{env,fetcher});
          return send(200, {message:{content}});
        }
        if (!/^[a-zA-Z0-9_.:/-]{1,100}$/.test(body.model || '')) return send(400, {error:'Invalid model'});
        const upstream = await fetcher('http://127.0.0.1:11434/api/chat', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({model:body.model, messages:body.messages, stream:false}),
          redirect:'error', signal:AbortSignal.timeout(60000)
        });
        if (!upstream.ok) return send(502, {error:'Ollama request failed'});
        const result = await upstream.json();
        return send(200, {message:{content:typeof result.message?.content === 'string' ? result.message.content : ''}});
      } catch { return send(502, {error:'AI provider unavailable'}); }
    }
    const asset = req.method === 'GET' && assets.get(req.url);
    if (!asset) return send(404, {error:'Not found'});
    res.writeHead(200, {'Content-Type':asset[1], 'X-Content-Type-Options':'nosniff', 'Cache-Control':'no-cache'});
    fs.createReadStream(path.join(site, asset[0])).on('error', () => res.destroy()).pipe(res);
  });
  return server;
}
if (require.main === module) {
  const server = createServer();
  server.on('error', error => { console.error('KAIROZ server:', error.message); process.exitCode = 1; });
  server.listen(3210, '127.0.0.1', () => console.log('KAIROZ: http://127.0.0.1:3210'));
}
module.exports = {createServer};
