const test=require('node:test');
const assert=require('node:assert/strict');
const {createPairing,startConnect,decodeBody}=require('../backend/connect.cjs');
test('Connect decodes gzip JSON and rejects oversized or unsupported encodings',()=>{
  const {gzipSync}=require('node:zlib');
  const input=Buffer.from(JSON.stringify({text:'hello'}));
  assert.deepEqual(decodeBody(gzipSync(input),'gzip'),{text:'hello'});
  assert.deepEqual(decodeBody(input),{text:'hello'});
  assert.throws(()=>decodeBody(input,'br'));
  assert.throws(()=>decodeBody(gzipSync(Buffer.alloc(7000001)),'gzip'));
});
test('pairing requires a current code and revocation invalidates sessions',()=>{
  const p=createPairing(),code=p.current().code;
  assert.equal(p.pair('invalid'),null);
  const token=p.pair(code);
  assert.ok(token && p.authorized(token));
  p.revoke();
  assert.equal(p.authorized(token),false);
});
test('LAN service is disabled unless explicitly configured',async()=>{
  assert.equal(await startConnect({}),null);
  await assert.rejects(startConnect({KAIROZ_CONNECT:'1'}),/requires/);
});
