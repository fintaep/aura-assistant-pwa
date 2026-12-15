const test = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('../desktop/server.cjs');

test('desktop serves assets and limits local inference to same-origin requests', async t => {
  const calls = [];
  const server = createServer({fetcher:async (url, options) => {
    calls.push({url, body:JSON.parse(options.body)});
    return {ok:true, json:async () => ({message:{content:'Hello'}})};
  }});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await fetch(base + '/')).status,200);
  const body = JSON.stringify({model:'llama3.2', messages:[{role:'user',content:'Hi'}]});
  const post = origin => fetch(base + '/api/chat', {method:'POST', headers:{'Content-Type':'application/json', Origin:origin}, body});
  assert.equal((await post('https://example.com')).status,403);
  assert.equal(calls.length,0);
  const response = await post(base);
  assert.equal(response.status,200);
  assert.equal((await response.json()).message.content,'Hello');
  assert.equal(calls[0].url,'http://127.0.0.1:11434/api/chat');
  assert.equal(calls[0].body.stream,false);
  assert.equal((await fetch(base + '/api/chat')).status,404);
});
