const test=require('node:test');
const assert=require('node:assert/strict');
const productivity=require('../site/kairoz-productivity.js');
const backup=require('../site/kairoz-backup.js');
const {createMonitor}=require('../backend/system-status.cjs');
function storage(){
  const map=new Map();
  return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
}
test('personal entries validate amounts and persist completion',()=>{
  const s=storage();
  const todo=productivity.add(s,{type:'todo',text:'Review'});
  productivity.toggle(s,todo.id);
  assert.equal(productivity.load(s)[0].done,true);
  productivity.add(s,{type:'expense',text:'Lunch',amount:'12.50',currency:'INR'});
  assert.equal(productivity.load(s)[0].cents,1250);
  assert.throws(()=>productivity.add(s,{type:'expense',text:'Bad',amount:'-2',currency:'INR'}));
});
test('daily briefing summarizes local tasks and expenses by currency',()=>{
  const s=storage();
  productivity.add(s,{type:'todo',text:'Open task'});
  const done=productivity.add(s,{type:'todo',text:'Finished task'});
  productivity.toggle(s,done.id);
  productivity.add(s,{type:'note',text:'Meeting notes'});
  productivity.add(s,{type:'expense',text:'Lunch',amount:'12.50',currency:'INR'});
  productivity.add(s,{type:'expense',text:'Coffee',amount:'3.00',currency:'USD'});
  const summary=productivity.dailySummary(s);
  assert.equal(summary.openTodos,1);assert.equal(summary.completedToday,1);assert.equal(summary.notes,1);
  assert.deepEqual(summary.openTasks,['Open task']);assert.deepEqual(summary.expenses,{USD:300,INR:1250});
});
test('focus sessions pause, resume and complete using the saved deadline',()=>{
  const s=storage();
  productivity.focusStart(s,{task:'Review',minutes:1},1000);
  assert.equal(productivity.focusLoad(s,11000).remaining,50);
  assert.equal(productivity.focusPause(s,11000).status,'paused');
  assert.equal(productivity.focusResume(s,21000).endsAt,71000);
  assert.equal(productivity.focusLoad(s,71000).status,'done');
  assert.equal(productivity.focusReset(s).status,'idle');
  assert.throws(()=>productivity.focusStart(s,{minutes:100}),/1 to 90 minutes/);
});
test('encrypted backup authenticates and restores only allowed data',async()=>{
  const s=storage(),target=storage();
  productivity.add(s,{type:'note',text:'Private note'});
  s.setItem('secret-token','do not export');
  const file=await backup.exportData(s,'a long test passphrase');
  assert.ok(!file.includes('Private note'));
  await assert.rejects(backup.decrypt(file,'incorrect passphrase'));
  const data=await backup.decrypt(file,'a long test passphrase');
  backup.restore(target,data);
  assert.equal(productivity.load(target)[0].text,'Private note');
  assert.equal(target.getItem('secret-token'),null);
});
test('system monitor returns real memory counters',async()=>{
  const data=await createMonitor({})();
  assert.ok(data.memory.total>0 && data.memory.free>=0);
});
