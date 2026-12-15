const test = require('node:test');
const assert = require('node:assert/strict');
const knowledge = require('../site/kairoz-knowledge.js');
const core = require('../site/kairoz-core.js');
test('local documents can be retrieved, included in chat and removed', async () => {
  const map = new Map();
  const storage = {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  knowledge.add(storage,'notes.txt','The project uses a cyan interface.');
  const documents = knowledge.search(storage,'What interface does the project use?');
  assert.equal(documents[0].name,'notes.txt');
  await core.ask({question:'interface',documents,storage,fetcher:async (_,options)=>{
    assert.match(JSON.parse(options.body).messages[0].content,/cyan interface/);
    return {ok:true,json:async()=>({message:{content:'Cyan'}})};
  }});
  knowledge.remove(storage,'notes.txt');
  assert.deepEqual(knowledge.search(storage,'interface'),[]);
  assert.throws(()=>knowledge.add(storage,'large.txt','x'.repeat(50001)));
});
