const test = require('node:test');
const assert = require('node:assert/strict');
const missions = require('../site/kairoz-missions.js');
test('missions persist, track progress and can be removed', () => {
  const data = new Map();
  const storage = {getItem:k=>data.get(k), setItem:(k,v)=>data.set(k,v)};
  assert.throws(()=>missions.create(storage,'',[]));
  const mission = missions.create(storage,'Release',['Build','Test']);
  missions.toggle(storage,mission.id,1);
  assert.equal(missions.progress(missions.load(storage)[0]),1);
  assert.throws(()=>missions.toggle(storage,mission.id,5));
  missions.remove(storage,mission.id);
  assert.deepEqual(missions.load(storage),[]);
});
